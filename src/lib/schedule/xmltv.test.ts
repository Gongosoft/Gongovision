import { parseXmltv } from '@iptv/xmltv';
import { toXmltv } from '@/lib/schedule/xmltv.ts';
import { describe, expect, it } from 'vite-plus/test';
import { handleXmltv, OFF_AIR_AFTER_MS, READ_CACHE_CONTROL, toScheduleResponse } from '@/lib/schedule/handlers.ts';
import type { StoredSchedule } from '@/types/schedule.d.ts';

const NOW = Date.parse('2026-12-21T23:30:00Z');

function stored(title = 'On now'): StoredSchedule {
	return {
		receivedAt: NOW,
		feed: {
			version: 2,
			generated_at: '2026-12-21T23:30:00Z',
			on_air: true,
			previous: [
				{
					title: 'Played',
					kind: 'local',
					url: null,
					started_at: '2026-12-21T22:40:00Z',
					ended_at: '2026-12-21T23:05:00Z'
				}
			],
			now: {
				title,
				kind: 'youtube',
				url: 'https://www.youtube.com/watch?v=abc&t=1',
				duration_s: 1500,
				started_at: '2026-12-21T23:20:00Z',
				paused: false,
				paused_at: null,
				position_s: null
			},
			next: [{ title: 'Up next', kind: 'local', url: null, duration_s: null, est_start: '2026-12-21T23:45:00Z' }]
		}
	};
}

describe('toXmltv', () => {
	it('lists what played, what is on and what is next', () => {
		const response = toScheduleResponse(stored(), NOW);
		const { channels, programmes } = parseXmltv(toXmltv(response, NOW));

		expect(channels?.map(({ id }) => id)).toEqual(['gongo']);
		expect(programmes?.map(({ channel, start, stop }) => [channel, start, stop])).toEqual([
			['gongo', new Date('2026-12-21T22:40:00Z'), new Date('2026-12-21T23:05:00Z')],
			['gongo', new Date('2026-12-21T23:20:00Z'), new Date('2026-12-21T23:45:00Z')],
			['gongo', new Date('2026-12-21T23:45:00Z'), undefined]
		]);
	});

	it('escapes titles and links', () => {
		const xml = toXmltv(toScheduleResponse(stored('Tom & <Jerry>\u0007'), NOW), NOW);

		expect(xml).toContain('<title>Tom &amp; &lt;Jerry&gt;</title>');
		expect(xml).toContain('<url>https://www.youtube.com/watch?v=abc&amp;t=1</url>');
	});
});

describe('handleXmltv', () => {
	const request = new Request('https://gongo.tv/stream/xmltv');

	it('answers with cacheable XML', async () => {
		const response = handleXmltv(request, stored(), NOW);

		expect(response.status).toBe(200);
		expect(response.headers.get('Content-Type')).toBe('application/xml; charset=utf-8');
		expect(response.headers.get('Cache-Control')).toBe(READ_CACHE_CONTROL);
		expect(await response.text()).toContain('On now');
	});

	it.each([
		['nothing was pushed', undefined, NOW],
		['the feed is too old', stored(), NOW + OFF_AIR_AFTER_MS + 1]
	])('keeps the channel but lists nothing when %s', async (_, value, now) => {
		const xml = await handleXmltv(request, value, now).text();

		expect(xml).toContain('<channel id="gongo">');
		expect(xml).not.toContain('<programme');
	});

	it('refuses other methods', () => {
		expect(handleXmltv(new Request(request, { method: 'POST' }), stored(), NOW).status).toBe(405);
	});
});
