import { STALE_AFTER_MS } from '@/lib/schedule/handlers.ts';
import type { ScheduleFeed, StoredSchedule } from '@/types/schedule.d.ts';

const MINUTE = 60;
/** like the Stream Manager's feed */
const PREVIOUS_S = 2 * 60 * MINUTE;
const NEXT_S = 3 * 60 * MINUTE;

interface Show {
	title: string;
	minutes: number;
	/** seconds of commercials after it */
	gap?: number;
	link?: boolean;
	/** the feed doesn't say how long it is */
	unknownLength?: boolean;
}

/** every kind of row the guide can show; it repeats, and what's on follows from the time of day */
const SHOWS: Show[] = [
	{ title: 'Show with a link', minutes: 27, link: true },
	{ title: 'Short show', minutes: 1.5, link: true },
	{ title: 'Show without a link', minutes: 29, gap: 30 },
	{ title: 'Another show', minutes: 25, link: true, gap: 15 },
	{ title: '日本語の番組 (Show in Japanese)', minutes: 25.5, gap: 600 },
	{ title: 'Show of unknown length', minutes: 48, unknownLength: true },
	{
		title: 'Show with a title so long that it has to wrap onto a second line, and on a phone probably onto a third one too',
		minutes: 12,
		link: true
	},
	{ title: '???', minutes: 4 }
];

interface Slot extends Show {
	start: number;
	end: number;
}

const length = ({ minutes, gap = 0 }: Show): number => minutes * MINUTE + gap;
const LOOP_S = SHOWS.reduce((sum, show) => sum + length(show), 0);

/** everything between two times, in seconds since 1970 */
function slotsBetween(from: number, to: number): Slot[] {
	const slots: Slot[] = [];
	let start = Math.floor(from / LOOP_S) * LOOP_S;
	while (start < to) {
		for (const show of SHOWS) {
			const end = start + show.minutes * MINUTE;
			if (end > from && start < to) {
				slots.push({ ...show, start, end });
			}
			start += length(show);
		}
	}
	return slots;
}

const iso = (seconds: number): string => new Date(Math.round(seconds) * 1000).toISOString();

const item = ({ title, link }: Slot): Pick<ScheduleFeed['previous'][number], 'kind' | 'title' | 'url'> => ({
	title,
	kind: link ? 'youtube' : 'local',
	url: link ? 'https://gongo.tv' : null
});
const duration = ({ start, end, unknownLength }: Slot): number | null =>
	unknownLength ? null : Math.round(end - start);

/** A made-up schedule for the dev server, so that the TV guide has something to show. */
export function fakeFeed(nowMs: number): ScheduleFeed {
	const now = nowMs / 1000;
	const slots = slotsBetween(now - PREVIOUS_S, now + NEXT_S);
	const current = slots.find(({ start, end }) => start <= now && now < end);

	return {
		version: 2,
		generated_at: iso(now),
		on_air: true,
		previous: slots
			.filter(({ end }) => end <= now)
			.map((slot) => Object.assign(item(slot), { started_at: iso(slot.start), ended_at: iso(slot.end) })),
		now: current
			? {
					...item(current),
					duration_s: duration(current),
					started_at: iso(current.start),
					paused: false,
					paused_at: null,
					position_s: null
				}
			: null,
		next: slots
			.filter(({ start }) => start > now)
			.map((slot) => Object.assign(item(slot), { duration_s: duration(slot), est_start: iso(slot.start) }))
	};
}

/** The latest pushed schedule, or the made-up one when nothing is pushing to the dev server. */
export function orFake(stored: StoredSchedule | undefined, now: number): StoredSchedule {
	return stored && now - stored.receivedAt < STALE_AFTER_MS ? stored : { feed: fakeFeed(now), receivedAt: now };
}
