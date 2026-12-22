import { describe, expect, it } from 'vite-plus/test';
import {
	handlePush,
	handleRead,
	MAX_BODY_BYTES,
	OFF_AIR_AFTER_MS,
	READ_CACHE_CONTROL,
	STALE_AFTER_MS,
	toScheduleResponse
} from '@/lib/schedule/handlers.ts';
import type { ScheduleFeed, ScheduleResponse, StoredSchedule } from '@/types/schedule.d.ts';

const SECRET = 'test-secret-token';
const NOW = Date.parse('2026-12-21T23:30:00Z');

/** the sample feed from the handoff */
function sampleFeed(): ScheduleFeed {
	return {
		version: 2,
		generated_at: '2026-12-21T23:30:00Z',
		on_air: true,
		previous: [
			{
				title: 'Net Cafe - Hackers',
				kind: 'youtube',
				url: 'https://www.youtube.com/watch?v=5X-AuiWwEnc',
				started_at: '2026-12-21T22:40:10Z',
				ended_at: '2026-12-21T23:05:02Z'
			}
		],
		now: {
			title: 'Net Cafe - 19980116 - NC203 - Gambling and Gaming',
			kind: 'youtube',
			url: 'https://www.youtube.com/watch?v=CF7qh7lFGyQ',
			duration_s: 1500,
			started_at: '2026-12-21T23:26:30Z',
			paused: false,
			paused_at: null,
			position_s: null
		},
		next: [
			{
				title: '001 - Alyeska: The Great Land (1986)',
				kind: 'local',
				url: null,
				duration_s: null,
				est_start: '2026-12-22T01:08:35Z'
			}
		]
	};
}

type Json = Record<string, unknown>;

/** the sample feed as loose JSON, changed by `change`, as a request body */
function feedWith(change: (feed: Json, now: Json) => void): string {
	const feed = sampleFeed() as unknown as Json;
	change(feed, feed.now as Json);
	return JSON.stringify(feed);
}

interface PushInit {
	body?: BodyInit | null;
	token?: string | null;
	contentType?: string | null;
	method?: string;
	headers?: Record<string, string>;
}

function pushRequest({
	body = JSON.stringify(sampleFeed()),
	token = SECRET,
	contentType = 'application/json',
	method = 'POST',
	headers = {}
}: PushInit): Request {
	const all: Record<string, string> = { ...headers };
	if (token !== null) {
		all.Authorization = `Bearer ${token}`;
	}
	if (contentType !== null) {
		all['Content-Type'] = contentType;
	}
	const init: RequestInit & { duplex?: 'half' } = { method, headers: all, body };
	if (body instanceof ReadableStream) {
		// Node needs this for a streamed request body
		init.duplex = 'half';
	}
	return new Request('https://gongo.tv/stream/schedule/push', init);
}

interface PushResult {
	response: Response;
	stored: StoredSchedule[];
}

/** `secret` defaults to the test secret; pass `undefined` explicitly for an unset one */
async function push(init: PushInit = {}, ...rest: [secret?: string]): Promise<PushResult> {
	const secret = rest.length > 0 ? rest[0] : SECRET;
	const stored: StoredSchedule[] = [];
	const response = await handlePush(pushRequest(init), {
		secret,
		store: async (value) => {
			stored.push(value);
		},
		now: NOW
	});
	return { response, stored };
}

async function statuses(inits: PushInit[]): Promise<number[]> {
	const results = await Promise.all(inits.map(async (init) => push(init)));
	return results.map(({ response }) => response.status);
}

function storedAt(age: number, change?: (feed: ScheduleFeed) => void): StoredSchedule {
	const feed = sampleFeed();
	change?.(feed);
	return { feed, receivedAt: NOW - age };
}

function expectOffAir(response: ScheduleResponse): void {
	expect(response.feed.state).toBe('off_air');
	expect(response.on_air).toBe(false);
	expect(response.previous).toEqual([]);
	expect(response.now).toBeNull();
	expect(response.next).toEqual([]);
}

describe('push auth', () => {
	it('stores a valid feed and replies 204', async () => {
		const { response, stored } = await push();
		expect(response.status).toBe(204);
		expect(response.headers.get('Cache-Control')).toBe('no-store');
		expect(stored).toEqual([{ feed: sampleFeed(), receivedAt: NOW }]);
	});

	it('replies 503 when the secret is not set', async () => {
		const results = await Promise.all([push({}, undefined), push({}, '')]);
		for (const { response, stored } of results) {
			expect(response.status).toBe(503);
			expect(stored).toHaveLength(0);
		}
	});

	it('replies 401 for a missing, wrong, or differently sized token', async () => {
		const tokens = [null, 'wrong', 'x', `${SECRET}x`, SECRET.slice(0, -1)];
		const results = await Promise.all(tokens.map(async (token) => push({ token })));
		for (const { response, stored } of results) {
			expect(response.status).toBe(401);
			expect(response.headers.get('WWW-Authenticate')).toBe('Bearer');
			expect(stored).toHaveLength(0);
		}
	});

	it('only accepts the Bearer scheme', async () => {
		const { response } = await push({ token: null, headers: { Authorization: `Basic ${SECRET}` } });
		expect(response.status).toBe(401);
	});

	it('checks the token before reading the body', async () => {
		const { response } = await push({ token: 'wrong', body: 'x'.repeat(MAX_BODY_BYTES + 1) });
		expect(response.status).toBe(401);
	});

	it('refuses other methods', async () => {
		const { response } = await push({ method: 'PUT' });
		expect(response.status).toBe(405);
		expect(response.headers.get('Allow')).toBe('POST');
	});
});

describe('push body', () => {
	it('accepts a charset on the content type', async () => {
		const { response } = await push({ contentType: 'application/json; charset=utf-8' });
		expect(response.status).toBe(204);
	});

	it('replies 415 for another content type', async () => {
		const types = [null, 'text/plain', 'application/x-www-form-urlencoded'];
		expect(await statuses(types.map((contentType) => ({ contentType })))).toEqual([415, 415, 415]);
	});

	it('replies 413 when Content-Length is over the cap', async () => {
		const { response } = await push({ headers: { 'Content-Length': String(MAX_BODY_BYTES + 1) } });
		expect(response.status).toBe(413);
	});

	it('replies 413 for a streamed body over the cap, whatever Content-Length says', async () => {
		const chunk = new TextEncoder().encode('x'.repeat(16 * 1024));
		let sent = 0;
		const body = new ReadableStream<Uint8Array>({
			pull(controller): void {
				if (sent > MAX_BODY_BYTES) {
					controller.close();
					return;
				}
				sent += chunk.byteLength;
				controller.enqueue(chunk);
			}
		});
		const { response, stored } = await push({ body, headers: { 'Content-Length': '10' } });
		expect(response.status).toBe(413);
		expect(stored).toHaveLength(0);
	});

	it('accepts a body of exactly the cap', async () => {
		const feed = JSON.stringify(sampleFeed());
		const padded = `${feed.slice(0, -1)}${' '.repeat(MAX_BODY_BYTES - feed.length)}}`;
		expect(new TextEncoder().encode(padded).byteLength).toBe(MAX_BODY_BYTES);
		const { response } = await push({ body: padded });
		expect(response.status).toBe(204);
	});

	it('replies 400 for broken JSON or bad UTF-8', async () => {
		const bodies = ['{"version": 2', '', new Uint8Array([0x7b, 0xff, 0x7d])];
		expect(await statuses(bodies.map((body) => ({ body })))).toEqual([400, 400, 400]);
	});
});

describe('push validation', () => {
	const invalid: [string, (feed: Json, now: Json) => void][] = [
		['version 1', (feed) => (feed.version = 1)],
		['missing on_air', (feed) => delete feed.on_air],
		['an offset time', (feed) => (feed.generated_at = '2026-12-21T23:30:00+01:00')],
		['a non-time', (feed) => (feed.generated_at = 'yesterday')],
		['an unknown kind', (_, now) => (now.kind = 'torrent')],
		['a negative duration', (_, now) => (now.duration_s = -5)],
		['a very long title', (_, now) => (now.title = 'a'.repeat(301))],
		['too many upcoming items', (feed) => (feed.next = Array.from({ length: 201 }, () => sampleFeed().next[0]))]
	];

	for (const [name, change] of invalid) {
		it(`replies 400 for ${name}`, async () => {
			const { response, stored } = await push({ body: feedWith(change) });
			expect(response.status).toBe(400);
			expect(stored).toHaveLength(0);
			const body = await response.json<{ error: string; issues: string[] }>();
			expect(body.error).toBe('invalid feed');
			expect(body.issues.length).toBeGreaterThan(0);
		});
	}

	it('refuses links that are not public https: ones', async () => {
		const urls = [
			'http://www.youtube.com/watch?v=abcdefghijk',
			'https://user:pass@example.com/video',
			'https://example.com:8443/video',
			'https://192.168.1.10/video',
			'https://2130706433/video',
			'https://[::1]/video',
			'https://localhost/video',
			'https://nas.local/video',
			'https://media.lan/video',
			'https://box.home/video',
			'https://svc.internal/video',
			'https://nas.localdomain/video',
			'https://printer.home.arpa/video',
			'https://wiki.corp/video',
			'not a url',
			'https://intranet/video',
			'file:///X:/AutoRip Staging/show.mkv',
			String.raw`X:\AutoRip Staging\show.mkv`,
			`https://example.com/${'a'.repeat(300)}`
		];
		const inits = urls.map((url) => ({ body: feedWith((_, now) => (now.url = url)) }));
		expect(await statuses(inits)).toEqual(urls.map(() => 400));
	});

	it('accepts public https links, including an explicit :443', async () => {
		const urls = ['https://archive.org/details/ez-internet-1995', 'https://example.com:443/a?b=c'];
		const inits = urls.map((url) => ({ body: feedWith((_, now) => (now.url = url)) }));
		expect(await statuses(inits)).toEqual([204, 204]);
	});

	it('drops fields the contract does not list', async () => {
		const body = feedWith((feed, now) => {
			feed.locator = String.raw`X:\private\path.mkv`;
			now.thumbnail = String.raw`X:\thumbs\1.jpg`;
		});
		const { response, stored } = await push({ body });
		expect(response.status).toBe(204);
		const saved = JSON.stringify(stored[0]?.feed);
		expect(saved).not.toContain('locator');
		expect(saved).not.toContain('thumbnail');
	});

	it('accepts now: null with on_air true (a bumper playing)', async () => {
		const { response } = await push({ body: feedWith((feed) => (feed.now = null)) });
		expect(response.status).toBe(204);
	});

	it('accepts a paused item', async () => {
		const body = feedWith((_, now) =>
			Object.assign(now, { paused: true, paused_at: '2026-12-21T23:28:00Z', position_s: 90.5 })
		);
		const { response } = await push({ body });
		expect(response.status).toBe(204);
	});
});

describe('read state', () => {
	it('is off_air when nothing was ever stored', () => {
		const response = toScheduleResponse(undefined, NOW);
		expectOffAir(response);
		expect(response.feed.updated_at).toBeNull();
		expect(response.generated_at).toBeNull();
	});

	it('is ok for a fresh push', () => {
		const response = toScheduleResponse(storedAt(5000), NOW);
		expect(response.feed).toEqual({ state: 'ok', updated_at: new Date(NOW - 5000).toISOString() });
		expect(response.now).toEqual(sampleFeed().now);
		expect(response.previous).toHaveLength(1);
		expect(response.next).toHaveLength(1);
	});

	it('turns stale after 90 s and off_air after 10 minutes', () => {
		expect(toScheduleResponse(storedAt(STALE_AFTER_MS), NOW).feed.state).toBe('ok');
		expect(toScheduleResponse(storedAt(STALE_AFTER_MS + 1), NOW).feed.state).toBe('stale');
		expect(toScheduleResponse(storedAt(OFF_AIR_AFTER_MS), NOW).feed.state).toBe('stale');
		expectOffAir(toScheduleResponse(storedAt(OFF_AIR_AFTER_MS + 1), NOW));
	});

	it('is off_air as soon as on_air is false', () => {
		expectOffAir(
			toScheduleResponse(
				storedAt(1000, (feed) => (feed.on_air = false)),
				NOW
			)
		);
	});

	it('keeps now: null while on air (a bumper) as ok', () => {
		const response = toScheduleResponse(
			storedAt(1000, (feed) => (feed.now = null)),
			NOW
		);
		expect(response.feed.state).toBe('ok');
		expect(response.now).toBeNull();
		expect(response.next).toHaveLength(1);
	});
});

describe('caching', () => {
	it('lets Workers Cache keep the read for 10 s', () => {
		const response = handleRead(new Request('https://gongo.tv/stream/schedule'), undefined, NOW);
		expect(response.status).toBe(200);
		expect(response.headers.get('Cache-Control')).toBe(READ_CACHE_CONTROL);
		expect(READ_CACHE_CONTROL).toBe('public, max-age=10');
		expect(response.headers.get('Content-Type')).toContain('application/json');
	});

	it('never caches a push reply, whatever the outcome', async () => {
		const results = await Promise.all([
			push(),
			push({ token: 'wrong' }),
			push({ contentType: 'text/plain' }),
			push({ body: '{' }),
			push({}, undefined)
		]);
		expect(results.map(({ response }) => response.headers.get('Cache-Control'))).toEqual(
			results.map(() => 'no-store')
		);
	});

	it('refuses writes on the read route', () => {
		const request = new Request('https://gongo.tv/stream/schedule', { method: 'POST', body: '{}' });
		expect(handleRead(request, undefined, NOW).status).toBe(405);
	});
});
