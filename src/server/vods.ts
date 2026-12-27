import { env } from 'cloudflare:workers';
import { episodeCode } from '@/utils/format.ts';
import { readMP4Duration } from '@/lib/vods/mp4.ts';
import { isAccessAuthorized } from '@/server/access.ts';
import { b2ObjectURL, listObjects, readB2Range } from '@/server/b2.ts';
import type { VOD, VODProgram } from '@/types/vod.d.ts';

const VOD_PREFIX = 'twitch_vods/';
const CHAT_DIR = 'chat/';
const CHAPTERS_PATH = '/vods/chapters/';
/** `[2026-01-04] Licensed 2 Gongo` */
const VOD_NAME = /^\[(?<airedOn>\d{4}-\d{2}-\d{2})\]\s*(?<title>.*)$/;

interface VODRow {
	id: number;
	name: string;
	title: string | null;
	airedOn: string | null;
	duration: number | null;
	size: number;
	chatSize: number | null;
	b2Key: string;
	available: 0 | 1;
}

interface SegmentRow extends Omit<VODProgram, 'episodeCode'> {
	vodId: number;
	season: number | null;
	number: number | null;
}

interface ChapterRow {
	start: number;
	end: number;
	title: string;
	episode: string | null;
}

/** Each takes a few requests, and a Worker only gets so many; the rest are for the next sync. */
const DURATIONS_PER_SYNC = 12;

/** Look up how long some of the VODs without a duration are, from their files' headers. */
async function fillDurations(db: D1Database): Promise<number> {
	const { results } = await db
		.prepare(
			// random, so files that can't be read don't keep the others waiting
			`SELECT id, b2_key AS key, size FROM vods
			 WHERE duration_s IS NULL AND synced_at IS NOT NULL AND missing_at IS NULL
			 ORDER BY random() LIMIT ?`
		)
		.bind(DURATIONS_PER_SYNC)
		.all<{ id: number; key: string; size: number }>();
	const found = await Promise.all(
		results.map(async ({ id, key, size }) => {
			const duration = await readMP4Duration(async (start, end) => readB2Range(key, start, end), size);
			if (duration === null) {
				console.warn(`vods sync: no duration in ${key}`);
				return [];
			}
			return [db.prepare('UPDATE vods SET duration_s = ? WHERE id = ?').bind(duration, id)];
		})
	);
	const updates = found.flat();
	if (updates.length > 0) {
		await db.batch(updates);
	}
	return updates.length;
}

/**
 * Reconcile the `vods` table with the B2 listing.
 *
 * Only bucket-derived fields are written. `title` and `aired_on` are filled from the filename
 * when nothing better is known, but never overwrite what is already stored; the segments are never
 * touched here. `duration_s` comes from the files themselves, a few per sync.
 */
export async function syncVods(db: D1Database): Promise<number | null> {
	const objects = await listObjects(VOD_PREFIX);
	if (!objects) {
		console.error('vods sync: B2 listing failed, nothing written');
		return null;
	}

	const chats = new Map<string, number>();
	const found: { key: string; name: string; title: string; airedOn: string | null; size: number }[] = [];

	for (const object of objects) {
		const relative = object.key.slice(VOD_PREFIX.length);
		if (relative.startsWith(CHAT_DIR)) {
			chats.set(relative.slice(CHAT_DIR.length).replace(/\.chat\.json$/, ''), object.size);
			continue;
		}
		if (relative.includes('/') || !relative.endsWith('.mp4')) {
			continue;
		}
		const name = relative.replace(/\.mp4$/, '');
		const groups = VOD_NAME.exec(name)?.groups;
		found.push({
			key: object.key,
			name,
			title: groups?.title || name,
			airedOn: groups?.airedOn ?? null,
			size: object.size
		});
	}

	const runAt = Date.now();
	const statements = found.map((vod) =>
		db
			.prepare(
				`INSERT INTO vods (b2_key, name, title, aired_on, size, chat_size, synced_at, updated_at)
			 VALUES (?, ?, ?, ?, ?, ?, ?, ?)
			 ON CONFLICT (b2_key) DO UPDATE SET
			 	title = COALESCE(vods.title, excluded.title),
			 	aired_on = COALESCE(vods.aired_on, excluded.aired_on),
			 	size = excluded.size,
			 	chat_size = excluded.chat_size,
			 	synced_at = excluded.synced_at,
			 	missing_at = NULL,
			 	updated_at = excluded.updated_at`
			)
			.bind(vod.key, vod.name, vod.title, vod.airedOn, vod.size, chats.get(vod.name) ?? null, runAt, runAt)
	);

	// D1 caps how much one batch may do, so the writes go in chunks. Sequential by design: a
	// failure should stop the run rather than leave half the rows in an ambiguous state.
	for (let index = 0; index < statements.length; index += 50) {
		// eslint-disable-next-line no-await-in-loop
		await db.batch(statements.slice(index, index + 50));
	}

	// Anything a previous sync saw that this one did not is no longer in the bucket. Rows that
	// were never synced (known but not uploaded) have no synced_at and are left alone.
	await db
		.prepare('UPDATE vods SET missing_at = ? WHERE missing_at IS NULL AND synced_at IS NOT NULL AND synced_at < ?')
		.bind(runAt, runAt)
		.run();

	await fillDurations(db);
	return found.length;
}

/**
 * Every playable VOD, plus every scanned one that is not (yet) in the bucket.
 *
 * The second kind is listed with `available: false` and no URL, so a show's appearances stay
 * complete before the upload catches up; the client decides where to surface them.
 */
export async function handleVodsList(): Promise<Response> {
	try {
		// Two flat queries instead of a join-plus-group-by: the segments are ~500 rows in total,
		// so bucketing them here is cheaper than making D1 aggregate.
		const [vodResult, segmentResult] = await env.DB.batch([
			env.DB.prepare(
				`SELECT v.id, v.name, v.title, v.aired_on AS airedOn, v.duration_s AS duration, v.size,
				        v.chat_size AS chatSize, v.b2_key AS b2Key,
				        (v.synced_at IS NOT NULL AND v.missing_at IS NULL) AS available
				 FROM vods v
				 WHERE (v.synced_at IS NOT NULL AND v.missing_at IS NULL)
				    OR EXISTS (SELECT 1 FROM vod_segments s WHERE s.vod_id = v.id)
				 ORDER BY v.name DESC`
			),
			env.DB.prepare(
				`SELECT s.vod_id AS vodId, p.slug, p.title, s.start_s AS startS, s.end_s AS endS,
				        COALESCE(e.title, s.episode) AS episode, e.season, e.number
				 FROM vod_segments s
				 JOIN vod_programs p ON p.id = s.program_id
				 LEFT JOIN vod_episodes e ON e.id = s.episode_id
				 ORDER BY s.start_s`
			)
		]);

		const byVOD = new Map<number, VODProgram[]>();
		for (const { vodId, season, number, ...program } of (segmentResult?.results ?? []) as SegmentRow[]) {
			const programs = byVOD.get(vodId) ?? [];
			programs.push({
				...program,
				episodeCode: season === null || number === null ? null : episodeCode(season, number)
			});
			byVOD.set(vodId, programs);
		}

		const vods = ((vodResult?.results ?? []) as VODRow[]).map((row): VOD => ({
			name: row.name,
			title: row.title,
			airedOn: row.airedOn,
			duration: row.duration,
			size: row.size,
			chatSize: row.chatSize,
			available: row.available === 1,
			url: row.available === 1 ? b2ObjectURL(row.b2Key) : null,
			programs: byVOD.get(row.id) ?? []
		}));

		return Response.json(vods, {
			headers: { 'Cache-Control': 'public, max-age=60, stale-while-revalidate=300' }
		});
	} catch (error) {
		console.error('D1 vods list failed:', error);
		return new Response(null, { status: 503 });
	}
}

/** POST, and only from behind Cloudflare Access (or localhost): it lists the bucket and writes D1. */
export async function handleVodSync(request: Request): Promise<Response> {
	if (request.method !== 'POST') {
		return new Response(null, { status: 405 });
	}
	if (!(await isAccessAuthorized(request))) {
		return new Response(null, { status: 403 });
	}
	try {
		const count = await syncVods(env.DB);
		if (count === null) {
			return Response.json({ synced: 0, error: 'b2 listing failed' }, { status: 502 });
		}
		return Response.json({ synced: count });
	} catch (error) {
		console.error('vods sync failed:', error);
		return new Response(null, { status: 503 });
	}
}

function pad(value: number, length = 2): string {
	return String(value).padStart(length, '0');
}

/** `HH:MM:SS.mmm`, the only timestamp format a WebVTT cue may use. */
export function toVTTTime(seconds: number): string {
	const total = Math.max(0, Math.round(seconds * 1000));
	const milliseconds = total % 1000;
	const whole = (total - milliseconds) / 1000;
	return `${pad(Math.floor(whole / 3600))}:${pad(Math.floor((whole % 3600) / 60))}:${pad(whole % 60)}.${pad(milliseconds, 3)}`;
}

function escapeCue(text: string): string {
	return text.replaceAll('-->', '->').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

/**
 * One cue per segment. Uncovered time becomes a non-highlightable gap range in
 * Video.js's `media-time-slider-chapters`, so no filler cues are needed.
 */
export function buildChaptersVTT(chapters: ChapterRow[], duration: number | null): string {
	const sorted = chapters.toSorted((a, b) => a.start - b.start || a.end - b.end);
	const cues: string[] = [];

	for (const [index, { start: rawStart, end: rawEnd, title, episode }] of sorted.entries()) {
		const start = Math.max(0, rawStart);
		const next = sorted[index + 1];
		let end = rawEnd;

		// Overlapping multi-segment appearances would produce overlapping cues, which WebVTT forbids.
		if (next) {
			end = Math.min(end, next.start);
		} else if (duration !== null) {
			end = Math.min(end, duration);
		}
		if (end <= start) {
			continue;
		}

		const text = episode && episode !== title ? `${title} — ${episode}` : title;
		cues.push(`${toVTTTime(start)} --> ${toVTTTime(end)}\n${escapeCue(text)}`);
	}

	return `WEBVTT\n\n${cues.join('\n\n')}${cues.length > 0 ? '\n' : ''}`;
}

export async function handleVodChapters(request: Request): Promise<Response> {
	const { pathname } = new URL(request.url);
	const name = decodeURIComponent(pathname.slice(CHAPTERS_PATH.length));

	if (!name) {
		return new Response(null, { status: 400 });
	}

	try {
		const vod = await env.DB.prepare('SELECT id, duration_s AS duration FROM vods WHERE name = ?')
			.bind(name)
			.first<{ id: number; duration: number | null }>();

		if (!vod) {
			return new Response(null, { status: 404 });
		}

		const { results } = await env.DB.prepare(
			`SELECT s.start_s AS start, s.end_s AS end, p.title,
			        COALESCE(e.title, s.episode) AS episode
			 FROM vod_segments s
			 JOIN vod_programs p ON p.id = s.program_id
			 LEFT JOIN vod_episodes e ON e.id = s.episode_id
			 WHERE s.vod_id = ?
			 ORDER BY s.start_s, s.id`
		)
			.bind(vod.id)
			.all<ChapterRow>();

		return new Response(buildChaptersVTT(results, vod.duration), {
			headers: {
				'Content-Type': 'text/vtt; charset=utf-8',
				'Cache-Control': 'public, max-age=300'
			}
		});
	} catch (error) {
		console.error('D1 chapters failed:', error);
		return new Response(null, { status: 503 });
	}
}
