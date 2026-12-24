import { describe, expect, it } from 'vite-plus/test';
import { buildGuide, MIN_LISTED_GAP_MS } from '@/lib/schedule/timeline.ts';
import type { GuideRow } from '@/lib/schedule/timeline.ts';
import type { ScheduleResponse } from '@/types/schedule.d.ts';

const at = (time: string): number => Date.parse(`2026-12-21T${time}Z`);

/** A 22:40–23:05, a 30 s bumper, B 23:05:30–23:30:30, a bumper, C 23:31–23:41, a 4-minute gap, D of unknown length */
function response(): ScheduleResponse {
	return {
		version: 2,
		generated_at: '2026-12-21T23:10:00Z',
		on_air: true,
		previous: [
			{
				title: 'A',
				kind: 'youtube',
				url: 'https://www.youtube.com/watch?v=5X-AuiWwEnc',
				started_at: '2026-12-21T22:40:00Z',
				ended_at: '2026-12-21T23:05:00Z'
			}
		],
		now: {
			title: 'B',
			kind: 'local',
			url: null,
			duration_s: 1500,
			started_at: '2026-12-21T23:05:30Z',
			paused: false,
			paused_at: null,
			position_s: null
		},
		next: [
			{
				title: 'C',
				kind: 'archive',
				url: 'https://archive.org/details/c',
				duration_s: 600,
				est_start: '2026-12-21T23:31:00Z'
			},
			{
				title: 'D',
				kind: 'url',
				url: 'https://example.com/d',
				duration_s: null,
				est_start: '2026-12-21T23:45:00Z'
			}
		],
		feed: { state: 'ok', updated_at: '2026-12-21T23:10:00Z' }
	};
}

function summary(rows: GuideRow[]): string[] {
	return rows.map((row) => `${row.state}:${row.title}`);
}

/** the guide at a time of day */
function guideAt(time: string, feed: ScheduleResponse = response()): GuideRow[] {
	return buildGuide(feed, at(time));
}

/** paused at 23:16 after 10.5 minutes of B; the feed's times are as of the pause */
function paused(): ScheduleResponse {
	const feed = response();
	Object.assign(feed.now!, { paused: true, paused_at: '2026-12-21T23:16:00Z', position_s: 630 });
	return feed;
}

function nowRow(rows: GuideRow[]): GuideRow {
	const row = rows.find((candidate) => candidate.state === 'now');
	if (!row) {
		throw new Error('no NOW row');
	}
	return row;
}

/** the NOW row at a time of day */
function nowAt(time: string, feed: ScheduleResponse = response()): GuideRow {
	return nowRow(guideAt(time, feed));
}

describe('NOW follows the viewer', () => {
	it('marks the item on screen as NOW, earlier rows played and later rows next', () => {
		expect(summary(guideAt('23:10:00'))).toEqual([
			'played:A',
			'played:Intermission',
			'now:B',
			'next:Intermission',
			'next:C',
			'next:Intermission',
			'next:D'
		]);
	});

	it('keeps the previous item as NOW while the viewer is still behind', () => {
		const rows = guideAt('23:04:50');
		expect(nowRow(rows).title).toBe('A');
		expect(summary(rows).slice(0, 3)).toEqual(['now:A', 'next:Intermission', 'next:B']);
	});

	it('lists a 30 s bumper as Intermission before, while and after it is on screen', () => {
		const bumpers = guideAt('23:10:00').filter((row) => row.type === 'intermission');
		expect(bumpers.slice(0, 2)).toMatchObject([
			{ state: 'played', start: at('23:05:00'), end: at('23:05:30') },
			{ state: 'next', start: at('23:30:30'), end: at('23:31:00') }
		]);
		expect(nowAt('23:05:15')).toMatchObject({ type: 'intermission', start: at('23:05:00'), end: at('23:05:30') });
	});

	it('shows the moment between back-to-back shows as Intermission only while it is on screen', () => {
		const feed = response();
		feed.now!.started_at = '2026-12-21T23:05:03Z';
		expect(summary(guideAt('23:10:00', feed)).slice(0, 2)).toEqual(['played:A', 'now:B']);
		expect(summary(guideAt('23:04:50', feed)).slice(0, 2)).toEqual(['now:A', 'next:B']);
		expect(nowAt('23:05:01', feed).type).toBe('intermission');
	});

	it.each([
		{ gap: MIN_LISTED_GAP_MS - 1, listed: false },
		{ gap: MIN_LISTED_GAP_MS, listed: true }
	])('lists a gap of $gap ms: $listed', ({ gap, listed }) => {
		const feed = response();
		feed.now!.started_at = new Date(at('23:05:00') + gap).toISOString();
		const rows = guideAt('23:10:00', feed);
		expect(rows.some((row) => row.type === 'intermission' && row.start === at('23:05:00'))).toBe(listed);
	});

	it('shows Intermission as NOW while a bumper plays (now: null)', () => {
		const feed = { ...response(), now: null };
		const rows = guideAt('23:20:00', feed);
		expect(nowRow(rows).title).toBe('Intermission');
		expect(nowRow(rows).end).toBe(at('23:31:00'));
	});

	it('shows a single Intermission when there is nothing at all', () => {
		const rows = buildGuide({ ...response(), previous: [], now: null, next: [] }, at('23:20:00'));
		expect(summary(rows)).toEqual(['now:Intermission']);
	});

	it('treats an item of unknown length with nothing after it as NOW', () => {
		const rows = guideAt('23:59:00');
		expect(nowRow(rows).title).toBe('D');
		expect(nowRow(rows).end).toBeNull();
		expect(nowRow(rows).progress).toBeNull();
	});

	it('ends an unknown-length item where the next one starts', () => {
		const feed = response();
		feed.now!.duration_s = null;
		const b = guideAt('23:10:00', feed).find((row) => row.title === 'B');
		expect(b?.end).toBe(at('23:31:00'));
		expect(b?.estimated).toBe(true);
		expect(b?.progress).toBeNull();
	});
});

describe('progress', () => {
	it('runs from the start to the end of the NOW row', () => {
		expect(nowAt('23:18:00').progress).toBeCloseTo(0.5);
	});
});

describe('pause', () => {
	it('holds the bar at the paused position', () => {
		expect(nowAt('23:16:00', paused()).progress).toBeCloseTo(0.42);
		expect(nowAt('23:40:00', paused()).progress).toBeCloseTo(0.42);
	});

	it('keeps the paused item as NOW however long the pause lasts', () => {
		expect(nowAt('23:55:00', paused()).title).toBe('B');
	});

	it('moves upcoming times by how long the viewer has watched the pause', () => {
		const rows = guideAt('23:21:00', paused());
		const c = rows.find((row) => row.title === 'C');
		expect(c?.start).toBe(at('23:36:00'));
		expect(rows.find((row) => row.title === 'B')?.end).toBe(at('23:35:30'));
	});

	it('does not move anything before the viewer reaches the pause', () => {
		const rows = guideAt('23:15:50', paused());
		expect(rows.find((row) => row.title === 'C')?.start).toBe(at('23:31:00'));
		expect(nowRow(rows).progress).toBeCloseTo(620 / 1500);
	});
});

describe('links', () => {
	it('keeps public https links and drops anything else', () => {
		const feed = response();
		feed.previous[0]!.url = 'http://example.com/a';
		const rows = guideAt('23:10:00', feed);
		expect(rows.find((row) => row.title === 'A')?.url).toBeNull();
		expect(rows.find((row) => row.title === 'C')?.url).toBe('https://archive.org/details/c');
	});
});
