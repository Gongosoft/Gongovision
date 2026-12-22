/**
 * Schedule feed v2, pushed by the Stream Manager.
 * Contract: `docs/contracts/schedule-json.md` in the Stream Manager repo.
 * Times are UTC ISO 8601 strings ending in `Z`.
 */

export type ScheduleItemKind = 'local' | 'youtube' | 'archive' | 'url';

interface ScheduleItemBase {
	title: string;
	kind: ScheduleItemKind;
	/** a public `https:` link, or `null` when there is no safe one */
	url: string | null;
}

/** played in the last 2 hours */
export interface SchedulePlayedItem extends ScheduleItemBase {
	started_at: string;
	ended_at: string;
}

/** playing now; `null` in the feed while nothing (or a bumper) plays */
export interface ScheduleNowItem extends ScheduleItemBase {
	/** `null` when the length isn't known */
	duration_s: number | null;
	/** while paused, as of the moment of the pause */
	started_at: string;
	paused: boolean;
	paused_at: string | null;
	position_s: number | null;
}

/** coming up in the next 3 hours */
export interface ScheduleNextItem extends ScheduleItemBase {
	duration_s: number | null;
	/** approximate; while paused, as if playback resumed at `paused_at` */
	est_start: string;
}

export interface ScheduleFeed {
	version: 2;
	generated_at: string;
	on_air: boolean;
	previous: SchedulePlayedItem[];
	now: ScheduleNowItem | null;
	next: ScheduleNextItem[];
}

/** what the Schedule Durable Object keeps */
export interface StoredSchedule {
	feed: ScheduleFeed;
	receivedAt: number;
}

/**
 * - `ok`: a push arrived in the last 90 s
 * - `stale`: no push for 90 s
 * - `off_air`: nothing playing, no push for 10 minutes, or none ever
 */
export type ScheduleFeedState = 'ok' | 'stale' | 'off_air';

/** `GET /stream/schedule`; when `off_air`, the lists are empty and `now` is `null` */
export interface ScheduleResponse extends Omit<ScheduleFeed, 'generated_at'> {
	generated_at: string | null;
	feed: {
		state: ScheduleFeedState;
		/** when the latest push arrived */
		updated_at: string | null;
	};
}

declare global {
	/** Workers-only; the DOM types this project checks against don't have it */
	interface SubtleCrypto {
		timingSafeEqual: (a: ArrayBuffer | ArrayBufferView, b: ArrayBuffer | ArrayBufferView) => boolean;
	}
}
