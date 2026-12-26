export interface NotificationPayload extends NotificationOptions {
	title: string;
	image?: string;
	timestamp?: number;
	data: { url: string };
}

export interface LiveBroadcastMessage {
	type: 'live';
	payload: NotificationPayload;
	timestamp: number;
}

export interface PushRetryPayload {
	endpoint: string;
	payload: NotificationPayload;
	/** sent by hand, so retries go out even while offline */
	manual: boolean;
}

/** body of `POST /notification/send`; a blank title falls back to `LIVE_NOTIFICATION`'s */
export interface NotificationSendRequest {
	title?: string;
	body?: string;
}

export interface NotificationSendResult {
	ok: boolean;
	message: string;
}

export interface PushSubscription {
	endpoint: string;
	expirationTime: number | null;
	keys: { p256dh: string; auth: string };
}

export interface EmailSubscription {
	email: string;
	token: string;
	confirmed: boolean;
	/** when the last confirmation email went out, missing on older entries */
	confirmationSentAt?: number;
}

export interface SubscriptionResult {
	ok: boolean;
	message: string;
}

export interface NotificationState {
	live: boolean;
	lastOfflineAt: number;
	discordWebhooks: string[];
	pushSubscriptions: PushSubscription[];
	emailSubscriptions: EmailSubscription[];
}
