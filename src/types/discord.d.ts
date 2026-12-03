import type { NotificationPayload } from '@/types/notification.d.ts';

/** a notification message awaiting its one retry */
export interface DiscordRetryPayload {
	url: string;
	/** the original detection time */
	occurredAt: number;
	payload: NotificationPayload;
	/** sent by hand, so retries go out even while offline */
	manual: boolean;
}

export interface DiscordDelivery {
	ok: boolean;
	/** webhook was deleted or otherwise invalidated */
	dead: boolean;
	/** seconds to wait before retrying, `null` when a retry would not help */
	retryIn: number | null;
	reason: string | null;
}
