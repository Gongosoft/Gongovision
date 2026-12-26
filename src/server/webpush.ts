import { z } from 'zod';
import { env } from 'cloudflare:workers';
import { sendNotification, setVapidDetails, WebPushError } from 'web-push';
import type { Notifications } from '@/server/notifications.ts';
import type { NotificationPayload, PushRetryPayload, PushSubscription } from '@/types/notification.d.ts';

const RETRY_SECONDS = 60;
const DEAD_STATUSES = new Set([404, 410]);
/** they all share the agent's state, which has to fit in one 2 MB row */
const MAX_SUBSCRIPTIONS = 1000;

/** the key lengths are the ones web-push requires: 65 and at least 16 bytes, base64url encoded */
const subscriptionSchema = z.object({
	endpoint: z.url({ protocol: /^https$/ }).max(1024),
	expirationTime: z.number().nullable().default(null),
	keys: z.object({
		p256dh: z.string().regex(/^[\w-]{87}=?$/),
		auth: z.string().regex(/^[\w-]{22,64}={0,2}$/)
	})
}) satisfies z.ZodType<PushSubscription>;

let initialized = false;

/** `null` on success, otherwise the push service's status (0 when the request never completed) */
async function send(sub: PushSubscription, payload: NotificationPayload): Promise<number | null> {
	if (!initialized) {
		setVapidDetails(env.VAPID_SUBJECT, env.VAPID_PUBLIC_KEY, env.VAPID_PRIVATE_KEY);
		initialized = true;
	}

	try {
		await sendNotification(sub, JSON.stringify(payload));
		return null;
	} catch (error: unknown) {
		return error instanceof WebPushError ? error.statusCode : 0;
	}
}

function removeSubscriptions(agent: Notifications, endpoints: string[]): void {
	if (endpoints.length > 0) {
		agent.setState({
			...agent.state,
			pushSubscriptions: agent.state.pushSubscriptions.filter((s) => !endpoints.includes(s.endpoint))
		});
	}
}

/** false when the subscription is malformed or the list is full; a known endpoint gets its keys updated */
function addSubscription(agent: Notifications, subscription: unknown): boolean {
	const parsed = subscriptionSchema.safeParse(subscription);
	if (!parsed.success) {
		return false;
	}
	const others = agent.state.pushSubscriptions.filter((s) => s.endpoint !== parsed.data.endpoint);
	if (others.length >= MAX_SUBSCRIPTIONS) {
		console.warn('push subscription refused: the list is full');
		return false;
	}
	agent.setState({ ...agent.state, pushSubscriptions: [...others, parsed.data] });
	return true;
}

function removeSubscription(agent: Notifications, endpoint: string): void {
	removeSubscriptions(agent, [endpoint]);
}

async function sendNotifications(agent: Notifications, payload: NotificationPayload, manual = false): Promise<void> {
	const results = await Promise.all(
		agent.state.pushSubscriptions.map(async (sub) => ({ endpoint: sub.endpoint, status: await send(sub, payload) }))
	);

	removeSubscriptions(
		agent,
		results.filter(({ status }) => status !== null && DEAD_STATUSES.has(status)).map((r) => r.endpoint)
	);

	try {
		await Promise.all(
			results.map(async ({ endpoint, status }) => {
				if (status !== null && status >= 500) {
					await agent.schedule(
						RETRY_SECONDS,
						'retryPushNotification',
						{ endpoint, payload, manual } satisfies PushRetryPayload,
						{ idempotent: true }
					);
				}
			})
		);
	} catch (error) {
		console.error('push sendNotifications failed to schedule retries:', error);
	}
}

async function retryNotification(agent: Notifications, retry: PushRetryPayload): Promise<void> {
	const sub = agent.state.pushSubscriptions.find((s) => s.endpoint === retry.endpoint);
	if ((!retry.manual && !agent.state.live) || !sub) {
		return;
	}

	const status = await send(sub, retry.payload);
	if (status !== null && DEAD_STATUSES.has(status)) {
		removeSubscriptions(agent, [retry.endpoint]);
	}
}

export const pushChannel = { addSubscription, removeSubscription, sendNotifications, retryNotification };
