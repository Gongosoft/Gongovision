import { z } from 'zod';
import { Agent, callable } from 'agents';
import { emailChannel } from '@/server/email.ts';
import { pushChannel } from '@/server/webpush.ts';
import { recordStreamEvent } from '@/server/rss.ts';
import { discordChannel } from '@/server/discord.ts';
import { isAccessAuthorized } from '@/server/access.ts';
import { getOwncastLiveStatus } from '@/server/owncast.ts';
import { getAngelThumpLiveStatus } from '@/server/angelthump.ts';
import type { DiscordRetryPayload } from '@/types/discord.d.ts';
import type { StreamStatus, StreamStatusResponse } from '@/types/stream.d.ts';
import type {
	LiveBroadcastMessage,
	NotificationPayload,
	NotificationSendRequest,
	NotificationSendResult,
	NotificationState,
	PushRetryPayload,
	PushSubscription
} from '@/types/notification.d.ts';

/** a blank title falls back to the stock one, a blank body is left out */
const sendRequestSchema = z.object({
	title: z
		.string()
		.trim()
		.max(100)
		.optional()
		.transform((title) => title || LIVE_NOTIFICATION.title),
	body: z
		.string()
		.trim()
		.max(500)
		.optional()
		.transform((body) => body || undefined)
}) satisfies z.ZodType<Pick<NotificationPayload, 'title' | 'body'>, NotificationSendRequest>;

/** `body` is set even when absent from `content`, so a manual notification without one has none */
function getPayload({
	title,
	body
}: Pick<NotificationPayload, 'title' | 'body'> = LIVE_NOTIFICATION): NotificationPayload {
	return { ...LIVE_NOTIFICATION, title, body, timestamp: Date.now() };
}

function emailParam(url: URL): string {
	return url.searchParams.get('email')?.toLowerCase().trim() ?? '';
}

function tokenParam(url: URL): string {
	return url.searchParams.get('token') ?? '';
}

export class Notifications extends Agent<Env, NotificationState> {
	public override initialState: NotificationState = {
		live: false,
		lastOfflineAt: 0,
		discordWebhooks: [],
		pushSubscriptions: [],
		emailSubscriptions: []
	};

	private ws: WebSocket | null = null;
	private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
	private angelthumpLive: boolean | null = null;
	private owncastLive: boolean | null = null;

	private get liveStatus(): StreamStatus | null {
		if (this.angelthumpLive === null && this.owncastLive === null) {
			return null;
		}
		return this.angelthumpLive === true || this.owncastLive === true ? 'online' : 'offline';
	}

	public override async onStart(): Promise<void> {
		await this.pollStreams();
		this.openWebSocket();
		await this.scheduleEvery(60, 'pollStreams');
	}

	private openWebSocket(): void {
		this.closeWebSocket();
		this.ws = new WebSocket(ANGELTHUMP.WS);

		this.ws.addEventListener('open', () => {
			this.ws!.send(JSON.stringify({ action: 'subscribe', channel: ANGELTHUMP.CHANNEL }));
		});

		this.ws.addEventListener('message', (event) => {
			if (typeof event.data !== 'string') {
				return;
			}
			try {
				const data = JSON.parse(event.data) as { action: string; live?: boolean };
				if (data.action === 'live') {
					this.angelthumpLive = data.live === true;
					void this.onLiveChange('ws');
				}
			} catch {
				/*_*/
			}
		});

		this.ws.addEventListener('close', () => {
			this.ws = null;
			this.scheduleReconnect();
		});

		this.ws.addEventListener('error', () => {
			this.ws?.close();
		});
	}

	private closeWebSocket(): void {
		if (this.reconnectTimer !== null) {
			clearTimeout(this.reconnectTimer);
			this.reconnectTimer = null;
		}
		if (this.ws) {
			this.ws.close();
			this.ws = null;
		}
	}

	private scheduleReconnect(): void {
		if (this.reconnectTimer !== null) {
			return;
		}
		this.reconnectTimer = setTimeout(() => {
			this.reconnectTimer = null;
			this.openWebSocket();
		}, 5000);
	}

	public async pollStreams(): Promise<void> {
		const [angelthumpLive, owncastLive] = await Promise.all([getAngelThumpLiveStatus(), getOwncastLiveStatus()]);

		if ((this.ws === null || this.angelthumpLive === null) && angelthumpLive !== null) {
			this.angelthumpLive = angelthumpLive;
		}
		if (owncastLive !== null) {
			this.owncastLive = owncastLive;
		}

		await this.onLiveChange('poll');
	}

	private async onLiveChange(source: 'ws' | 'poll'): Promise<void> {
		const status = this.liveStatus;
		if (status === null || this.state.live === (status === 'online')) {
			return;
		}

		const live = status === 'online';
		console.info('onLiveChange:', {
			from: this.state.live,
			to: live,
			source,
			angelthumpLive: this.angelthumpLive,
			owncastLive: this.owncastLive
		});
		const now = Date.now();
		const reconnected = live && now - this.state.lastOfflineAt < 3 * 60_000;
		this.setState({ ...this.state, live, lastOfflineAt: live ? this.state.lastOfflineAt : now });

		await this.recordLiveFeedEvent(status, source);

		if (reconnected) {
			console.info('back online within the reconnect window, not notifying');
		} else if (live) {
			await this.notifyLive();
		}
	}

	private async recordLiveFeedEvent(status: StreamStatus, source: 'ws' | 'poll'): Promise<void> {
		try {
			await recordStreamEvent(this.env.DB, { status, source, occurredAt: Date.now() });
		} catch (error) {
			console.error('recordStreamEvent failed:', error);
		}
	}

	private async notifyLive(payload = getPayload(), manual = false): Promise<void> {
		await Promise.allSettled([
			discordChannel.sendNotifications(this, payload, manual),
			pushChannel.sendNotifications(this, payload, manual),
			emailChannel.sendNotifications(this, payload)
		]);

		this.broadcast(
			JSON.stringify({
				type: 'live',
				payload,
				timestamp: payload.timestamp ?? Date.now()
			} satisfies LiveBroadcastMessage)
		);
	}

	public async retryDiscordNotification(retry: DiscordRetryPayload): Promise<void> {
		await discordChannel.retryNotification(this, retry);
	}

	public async retryPushNotification(retry: PushRetryPayload): Promise<void> {
		await pushChannel.retryNotification(this, retry);
	}

	private async sendRequest(request: Request): Promise<Response> {
		if (request.method !== 'POST') {
			return new Response('Method Not Allowed', { status: 405, headers: { Allow: 'POST' } });
		}
		if (!(await isAccessAuthorized(request))) {
			return Response.json({ ok: false, message: 'InsufficientPermissions' } satisfies NotificationSendResult, {
				status: 403
			});
		}

		const parsed = sendRequestSchema.safeParse(await request.json().catch(() => null));
		if (!parsed.success) {
			return Response.json(
				{ ok: false, message: z.prettifyError(parsed.error) } satisfies NotificationSendResult,
				{
					status: 400
				}
			);
		}

		console.info('manual notification:', parsed.data);
		await this.notifyLive(getPayload(parsed.data), true);

		return Response.json({ ok: true, message: 'notification sent' } satisfies NotificationSendResult, {
			headers: { 'Cache-Control': 'no-store' }
		});
	}

	public override async onRequest(request: Request): Promise<Response> {
		const url = new URL(request.url);
		const path = url.pathname;

		if (request.method === 'POST' && path.endsWith('/discord/subscribe')) {
			const { webhook } = await request.json<{ webhook?: string }>();
			const result = await discordChannel.addSubscription(this, webhook ?? '');
			return Response.json(result, { status: result.ok ? 200 : 400 });
		}

		if (request.method === 'POST' && path.endsWith('/email/subscribe')) {
			const body = await request.json<{ email?: string }>();
			const result = await emailChannel.addSubscription(this, body.email ?? '');
			return Response.json(result, { status: result.ok ? 200 : 400 });
		}

		if (request.method === 'GET' && path.endsWith('/email/confirm')) {
			const result = emailChannel.confirmSubscription(this, emailParam(url), tokenParam(url));
			return new Response(result.message, { status: result.ok ? 200 : 400 });
		}

		if ((request.method === 'GET' || request.method === 'POST') && path.endsWith('/email/unsubscribe')) {
			const result = emailChannel.removeSubscription(this, emailParam(url), tokenParam(url));
			return new Response(result.message, { status: result.ok ? 200 : 400 });
		}

		if (request.method === 'POST' && path === '/notification/send') {
			return this.sendRequest(request);
		}

		if (request.method === 'GET' && path.endsWith('/publickey')) {
			return Response.json({ publicKey: this.env.VAPID_PUBLIC_KEY });
		}

		if (request.method === 'POST' && path.endsWith('/subscribe')) {
			const sub: PushSubscription = await request.json();
			return Response.json(this.subscribe(sub));
		}

		if (request.method === 'POST' && path.endsWith('/unsubscribe')) {
			const { endpoint } = await request.json<{ endpoint: string }>();
			return Response.json(this.unsubscribe(endpoint));
		}

		if (request.method === 'GET' && path.endsWith('/stats')) {
			return Response.json(this.getStats());
		}

		if (request.method === 'GET' && path === '/stream/status') {
			return Response.json(this.getStreamStatus(), {
				headers: { 'Cache-Control': 'no-store' }
			});
		}

		return new Response('daxMug', { status: 404 });
	}

	@callable()
	public getVapidPublicKey(): string {
		return this.env.VAPID_PUBLIC_KEY;
	}

	@callable()
	public subscribe(subscription: PushSubscription): { ok: boolean } {
		pushChannel.addSubscription(this, subscription);
		return { ok: true };
	}

	@callable()
	public unsubscribe(endpoint: string): { ok: boolean } {
		pushChannel.removeSubscription(this, endpoint);
		return { ok: true };
	}

	@callable()
	public getStreamStatus(): StreamStatusResponse {
		return { live: this.state.live, angelthump: this.angelthumpLive, owncast: this.owncastLive };
	}

	@callable()
	public getStats(): {
		lastOfflineAt: number;
		discordWebhooks: number;
		emailSubscriptions: number;
		emailConfirmed: number;
		pushSubscriptions: number;
	} {
		return {
			lastOfflineAt: this.state.lastOfflineAt,
			discordWebhooks: this.state.discordWebhooks.length,
			emailSubscriptions: this.state.emailSubscriptions.length,
			emailConfirmed: this.state.emailSubscriptions.filter((s) => s.confirmed).length,
			pushSubscriptions: this.state.pushSubscriptions.length
		};
	}
}
