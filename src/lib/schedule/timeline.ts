import { isPublicHttpsUrl } from '@/lib/schedule/url.ts';
import type { ScheduleResponse } from '@/types/schedule.d.ts';

/**
 * a gap at least this long (a commercial, a bumper, a break) gets its own "Intermission" row; the
 * second or so between back-to-back shows doesn't, unless it's on screen
 */
export const MIN_LISTED_GAP_MS = 10_000;

export type GuideRowState = 'played' | 'now' | 'next';

export interface GuideRow {
	key: string;
	type: 'show' | 'intermission';
	title: string;
	/** re-checked here, so a row only links when the link is a public https: one */
	url: string | null;
	start: number;
	/** `null` when the length is unknown and nothing follows */
	end: number | null;
	state: GuideRowState;
	/** an upcoming time, or the end of an item whose length is a guess */
	estimated: boolean;
	/** 0 to 1 for the NOW row when its length is known, otherwise `null` */
	progress: number | null;
}

interface Entry {
	title: string;
	url: string | null;
	start: number;
	end: number | null;
	estimated: boolean;
	/** the feed's `now` item, which carries the pause details */
	current: boolean;
}

const SECOND = 1000;

/** how long the viewer has been watching a pause; upcoming times move by this much */
function pauseShift(response: ScheduleResponse, viewerTime: number): number {
	const { now } = response;
	if (!now?.paused || !now.paused_at) {
		return 0;
	}
	return Math.max(0, viewerTime - Date.parse(now.paused_at));
}

/** `[...previous, now, ...next]` as one list of time spans */
export function toEntries(response: ScheduleResponse, viewerTime: number): Entry[] {
	const shift = pauseShift(response, viewerTime);
	const next = response.next.map((item) => ({
		...item,
		start: Date.parse(item.est_start) + shift
	}));

	const entries: Entry[] = response.previous.map((item) => ({
		title: item.title,
		url: item.url,
		start: Date.parse(item.started_at),
		end: Date.parse(item.ended_at),
		estimated: false,
		current: false
	}));

	if (response.now) {
		const start = Date.parse(response.now.started_at);
		const known = response.now.duration_s !== null;
		entries.push({
			title: response.now.title,
			url: response.now.url,
			start,
			end: known ? start + response.now.duration_s! * SECOND + shift : (next[0]?.start ?? null),
			estimated: !known,
			current: true
		});
	}

	for (const [index, item] of next.entries()) {
		const known = item.duration_s !== null;
		entries.push({
			title: item.title,
			url: item.url,
			start: item.start,
			end: known ? item.start + item.duration_s! * SECOND : (next[index + 1]?.start ?? null),
			estimated: true,
			current: false
		});
	}

	return entries.toSorted((a, b) => a.start - b.start);
}

function covers(start: number, end: number | null, time: number): boolean {
	return time >= start && (end === null || time < end);
}

interface Slot {
	row: GuideRow;
	/** the item behind a show row; `null` for an intermission */
	entry: Entry | null;
}

function intermission(key: string, start: number, end: number | null): Slot {
	return {
		row: {
			key,
			type: 'intermission',
			title: 'Intermission',
			url: null,
			start,
			end,
			state: 'next',
			estimated: false,
			progress: null
		},
		entry: null
	};
}

function show(entry: Entry): Slot {
	return {
		row: {
			key: `show-${entry.start}-${entry.title}`,
			type: 'show',
			title: entry.title,
			url: entry.url !== null && isPublicHttpsUrl(entry.url) ? entry.url : null,
			start: entry.start,
			end: entry.end,
			state: 'next',
			estimated: entry.estimated,
			progress: null
		},
		entry
	};
}

function progressOf(entry: Entry, response: ScheduleResponse, viewerTime: number): number | null {
	if (entry.end === null || entry.end <= entry.start) {
		return null;
	}
	const { now } = response;
	let elapsed = viewerTime - entry.start;
	if (entry.current && now?.paused && now.paused_at && now.position_s !== null) {
		// hold the bar where the pause happened, once the viewer's picture reaches it
		elapsed = Math.min(elapsed, now.position_s * SECOND);
		if (entry.estimated || now.duration_s === null) {
			return null;
		}
		return Math.min(1, Math.max(0, elapsed / (now.duration_s * SECOND)));
	}
	if (entry.estimated) {
		return null;
	}
	return Math.min(1, Math.max(0, elapsed / (entry.end - entry.start)));
}

/**
 * The guide's rows at `viewerTime` (the moment the viewer's picture shows). The NOW row is
 * whichever row covers that moment; any stretch no item covers is an "Intermission" row.
 */
export function buildGuide(response: ScheduleResponse, viewerTime: number): GuideRow[] {
	const entries = toEntries(response, viewerTime);
	const slots: Slot[] = [];

	// nothing yet on the viewer's screen: the gap runs from now until the first item
	const [first] = entries;
	if (!first || viewerTime < first.start) {
		slots.push(intermission('gap-before', viewerTime, first?.start ?? null));
	}

	for (const [index, entry] of entries.entries()) {
		const previousEnd = index > 0 ? entries[index - 1]!.end : null;
		if (previousEnd !== null && entry.start > previousEnd) {
			const gap = entry.start - previousEnd;
			if (gap >= MIN_LISTED_GAP_MS || covers(previousEnd, entry.start, viewerTime)) {
				slots.push(intermission(`gap-${previousEnd}`, previousEnd, entry.start));
			}
		}
		slots.push(show(entry));
	}

	const last = entries.at(-1);
	if (last && last.end !== null && viewerTime >= last.end) {
		slots.push(intermission('gap-after', last.end, null));
	}

	// the latest row that covers the moment wins, in case two items overlap by a moment
	const nowIndex = slots.findLastIndex(({ row }) => covers(row.start, row.end, viewerTime));

	for (const [index, { row, entry }] of slots.entries()) {
		if (index === nowIndex) {
			row.state = 'now';
			row.progress = entry ? progressOf(entry, response, viewerTime) : null;
		} else if (nowIndex === -1 ? row.end !== null && row.end <= viewerTime : index < nowIndex) {
			row.state = 'played';
		}
	}

	return slots.map(({ row }) => row);
}
