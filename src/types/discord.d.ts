/** a notification message awaiting its one retry */
export interface DiscordRetryPayload {
	webhookId: number;
	/** the original detection time */
	occurredAt: number;
}

export interface DiscordDelivery {
	ok: boolean;
	/** webhook was deleted or otherwise invalidated */
	dead: boolean;
	/** seconds to wait before retrying, `null` when a retry would not help */
	retryIn: number | null;
	reason: string | null;
}
