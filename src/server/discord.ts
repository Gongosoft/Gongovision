import avatar_url from '@/assets/images/emotes/7tv/Gongor.avif?no-inline';
import type { Notifications } from '@/server/notifications.ts';
import type { DiscordDelivery, DiscordRetryPayload } from '@/types/discord.d.ts';
import type { NotificationPayload, SubscriptionResult } from '@/types/notification.d.ts';
import type { APIEmbed, RESTPostAPIWebhookWithTokenJSONBody, RESTRateLimit } from 'discord-api-types/v10';

const WEBHOOK_REGEX =
	/^https:\/\/(?:canary\.|ptb\.)?discord(?:app)?\.com\/api\/webhooks\/(?<id>\d{17,20})\/(?<token>[A-Za-z0-9._-]{50,120})\/?$/;

const DEAD_STATUSES = new Set([401, 404, 410]);
const DEFAULT_RETRY_SECONDS = 60;
const MAX_RETRY_SECONDS = 900;
const MAX_WEBHOOKS = 100;
const REQUEST_TIMEOUT = 5000;

/** #fffc3f as a Discord embed colour */
const LIVE_COLOR = 16_776_255;

interface SendResult {
	ok: boolean;
	/** `null` when the request never completed */
	status: number | null;
	/** seconds Discord asked us to wait (429 only) */
	retryAfter: number | null;
}

function message(embed: APIEmbed): RESTPostAPIWebhookWithTokenJSONBody {
	return {
		username: 'gongo',
		allowed_mentions: { parse: [] },
		embeds: [embed],
		avatar_url: `${BASE_URL}${avatar_url}`
	};
}

function liveMessage(payload: NotificationPayload, occurredAt: number): RESTPostAPIWebhookWithTokenJSONBody {
	return message({
		title: payload.title,
		url: `${BASE_URL}${payload.data.url}`,
		description: payload.body,
		color: LIVE_COLOR,
		timestamp: new Date(occurredAt).toISOString()
	});
}

function confirmationMessage(): RESTPostAPIWebhookWithTokenJSONBody {
	return message({
		title: 'notifications enabled',
		url: `${BASE_URL}${LIVE_NOTIFICATION.data.url}`,
		description: 'yay',
		color: LIVE_COLOR,
		timestamp: new Date().toISOString()
	});
}

function parseWebhookUrl(raw: string): string | null {
	const match = WEBHOOK_REGEX.exec(raw.trim());
	const id = match?.groups?.id;
	const token = match?.groups?.token;

	return id && token ? `https://discord.com/api/webhooks/${id}/${token}` : null;
}

/** Discord puts a float `retry_after` in the 429 body; the standard header is the fallback */
async function retryAfterSeconds(response: Response): Promise<number | null> {
	try {
		const { retry_after: seconds } = await response.json<RESTRateLimit>();
		if (typeof seconds === 'number') {
			return seconds;
		}
	} catch {
		/*_*/
	}

	const header = Number.parseFloat(response.headers.get('retry-after') ?? '');
	return Number.isFinite(header) ? header : null;
}

async function send(url: string, body: RESTPostAPIWebhookWithTokenJSONBody): Promise<SendResult> {
	try {
		const response = await fetch(url, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json', 'User-Agent': 'DiscordBot (https://gongo.tv, 1.0)' },
			body: JSON.stringify(body),
			signal: AbortSignal.timeout(REQUEST_TIMEOUT)
		});

		if (response.ok) {
			return { ok: true, status: response.status, retryAfter: null };
		}

		return {
			ok: false,
			status: response.status,
			retryAfter: response.status === 429 ? await retryAfterSeconds(response) : null
		};
	} catch {
		return { ok: false, status: null, retryAfter: null };
	}
}

function retryDelay(result: SendResult): number | null {
	if (result.status === null || result.status >= 500) {
		return DEFAULT_RETRY_SECONDS;
	}
	if (result.status === 429) {
		return Math.min(MAX_RETRY_SECONDS, Math.max(1, Math.ceil(result.retryAfter ?? DEFAULT_RETRY_SECONDS)));
	}
	return null;
}

function failureReason(result: SendResult): string {
	return result.status === null ? 'network error' : `HTTP ${result.status}`;
}

async function deliver(url: string, body: RESTPostAPIWebhookWithTokenJSONBody): Promise<DiscordDelivery> {
	const result = await send(url, body);
	if (result.ok) {
		return { ok: true, dead: false, retryIn: null, reason: null };
	}

	const dead = result.status !== null && DEAD_STATUSES.has(result.status);
	const reason = failureReason(result);
	console.warn('Discord webhook delivery failed:', reason);

	return { ok: false, dead, retryIn: dead ? null : retryDelay(result), reason };
}

async function testWebhook(url: string): Promise<DiscordDelivery> {
	return deliver(url, confirmationMessage());
}

async function notifyWebhook(url: string, payload: NotificationPayload, occurredAt: number): Promise<DiscordDelivery> {
	return deliver(url, liveMessage(payload, occurredAt));
}

function removeWebhooks(agent: Notifications, urls: string[]): void {
	if (urls.length > 0) {
		agent.setState({
			...agent.state,
			discordWebhooks: agent.state.discordWebhooks.filter((url) => !urls.includes(url))
		});
	}
}

async function addSubscription(agent: Notifications, raw: string): Promise<SubscriptionResult> {
	const url = parseWebhookUrl(raw);
	if (!url) {
		return { ok: false, message: 'invalid Discord webhook URL' };
	}
	if (agent.state.discordWebhooks.includes(url)) {
		return { ok: true, message: 'this webhook is already subscribed' };
	}
	if (agent.state.discordWebhooks.length >= MAX_WEBHOOKS) {
		return { ok: false, message: 'too many Discord webhooks subscribed, try again later' };
	}

	const test = await testWebhook(url);
	if (!test.ok) {
		return {
			ok: false,
			message: test.dead
				? 'Discord did not recognise that webhook'
				: `Discord rejected the test message (${test.reason})`
		};
	}

	if (!agent.state.discordWebhooks.includes(url)) {
		agent.setState({ ...agent.state, discordWebhooks: [...agent.state.discordWebhooks, url] });
	}
	return { ok: true, message: 'Discord webhook registered!' };
}

async function sendNotifications(agent: Notifications, payload: NotificationPayload, manual = false): Promise<void> {
	const occurredAt = payload.timestamp ?? Date.now();
	const results = await Promise.all(
		agent.state.discordWebhooks.map(async (url) => ({ url, ...(await notifyWebhook(url, payload, occurredAt)) }))
	);

	removeWebhooks(
		agent,
		results.filter((result) => result.dead).map((result) => result.url)
	);

	try {
		await Promise.all(
			results.map(async ({ url, retryIn }) => {
				if (retryIn !== null) {
					await agent.schedule(
						retryIn,
						'retryDiscordNotification',
						{ url, occurredAt, payload, manual } satisfies DiscordRetryPayload,
						{ idempotent: true }
					);
				}
			})
		);
	} catch (error) {
		console.error('Discord sendNotifications failed to schedule retries:', error);
	}
}

async function retryNotification(agent: Notifications, retry: DiscordRetryPayload): Promise<void> {
	if ((!retry.manual && !agent.state.live) || !agent.state.discordWebhooks.includes(retry.url)) {
		return;
	}

	const result = await notifyWebhook(retry.url, retry.payload, retry.occurredAt);
	if (result.dead) {
		removeWebhooks(agent, [retry.url]);
	}
}

export const discordChannel = { addSubscription, sendNotifications, retryNotification };
