import type { OwncastStatus } from '@/types/owncast.d.ts';

export interface StreamInfoResponse {
	owncast: OwncastStatus | null;
}

export interface StreamStatusResponse {
	live: boolean;
	owncast: boolean | null;
}

export type StreamStatus = 'online' | 'offline';

/** 'ws' was the AngelThump WebSocket; only older rows have it */
export type StreamEventSource = 'ws' | 'poll';

/** one row of the `stream_events` [D1 table](../server/schema.sql) */
export interface StreamEvent {
	id: number;
	status: StreamStatus;
	source: StreamEventSource;
	occurredAt: number;
}
