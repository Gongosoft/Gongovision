import { env } from 'cloudflare:workers';
import { sendNotification, setVapidDetails, WebPushError } from 'web-push';
import type { Notifications } from '@/server/notifications.ts';
import type { NotificationPayload, PushRetryPayload, PushSubscription } from '@/types/notification.d.ts';

const RETRY_SECONDS = 60;
const DEAD_STATUSES = new Set([404, 410]);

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

function addSubscription(agent: Notifications, subscription: PushSubscription): void {
	if (!agent.state.pushSubscriptions.some((s) => s.endpoint === subscription.endpoint)) {
		agent.setState({
			...agent.state,
			pushSubscriptions: [...agent.state.pushSubscriptions, subscription]
		});
	}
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
