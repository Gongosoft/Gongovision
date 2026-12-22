import { z } from 'zod';
import { isPublicHttpsUrl, MAX_URL_LENGTH } from '@/lib/schedule/url.ts';
import type { ScheduleFeed } from '@/types/schedule.d.ts';

export const MAX_TITLE_LENGTH = 300;
/** the feed sends at most 60 upcoming items by default; this leaves room if that's raised */
export const MAX_ITEMS = 200;
/** a week; longer than anything that plays */
const MAX_SECONDS = 7 * 24 * 60 * 60;

/** UTC with `Z`, as the contract says; offsets are refused */
const time = z.iso.datetime();
const seconds = z.number().finite().min(0).max(MAX_SECONDS);

const item = {
	title: z.string().max(MAX_TITLE_LENGTH),
	kind: z.enum(['local', 'youtube', 'archive', 'url']),
	url: z.string().max(MAX_URL_LENGTH).refine(isPublicHttpsUrl, { message: 'not a public https: link' }).nullable()
};

const playedItem = z.object({ ...item, started_at: time, ended_at: time });

const nowItem = z.object({
	...item,
	duration_s: seconds.nullable(),
	started_at: time,
	paused: z.boolean(),
	paused_at: time.nullable(),
	position_s: seconds.nullable()
});

const nextItem = z.object({ ...item, duration_s: seconds.nullable(), est_start: time });

/** feed v2; unknown fields are dropped, so only what's listed here is ever stored or served */
export const scheduleFeedSchema = z.object({
	version: z.literal(2),
	generated_at: time,
	on_air: z.boolean(),
	previous: z.array(playedItem).max(MAX_ITEMS),
	now: nowItem.nullable(),
	next: z.array(nextItem).max(MAX_ITEMS)
}) satisfies z.ZodType<ScheduleFeed>;
