import { env } from 'cloudflare:workers';
import { isAccessAuthorized } from '@/server/access.ts';
import { b2ObjectURL, listObjects } from '@/server/b2.ts';

const CLIPS_PREFIX = 'clips/';
const CLIP_NAME = /^\[(?<airedOn>\d{4}-\d{2}-\d{2})\] (?<title>.+) \[(?<author>[^\]]+)\]$/;

interface ClipRow {
	name: string;
	title: string;
	author: string | null;
	airedOn: string | null;
	size: number;
	b2Key: string;
}

/**
 * Reconcile the `clips` table with the B2 listing.
 *
 * Only `.mp4` keys become rows, which is what keeps non-media objects (folder markers, stray
 * archives) out of the player's rotation. A clip whose name does not follow the
 * `[YYYY-MM-DD] title [author]` convention is still stored, with the raw stem as its title, so a
 * naming change can never make a clip invisible.
 */
export async function syncClips(db: D1Database): Promise<number | null> {
	const objects = await listObjects(CLIPS_PREFIX);
	if (!objects) {
		console.error('clips sync: B2 listing failed, nothing written');
		return null;
	}

	const found: {
		key: string;
		name: string;
		title: string;
		author: string | null;
		airedOn: string | null;
		size: number;
	}[] = [];

	for (const object of objects) {
		const relative = object.key.slice(CLIPS_PREFIX.length);
		if (relative.includes('/') || !relative.endsWith('.mp4')) {
			continue;
		}
		const name = relative.replace(/\.mp4$/, '');
		const groups = CLIP_NAME.exec(name)?.groups;
		found.push({
			key: object.key,
			name,
			title: groups?.title ?? name,
			author: groups?.author ?? null,
			airedOn: groups?.airedOn ?? null,
			size: object.size
		});
	}

	const runAt = Date.now();
	const statements = found.map((clip) =>
		db
			.prepare(
				`INSERT INTO clips (b2_key, name, title, author, aired_on, size, synced_at, updated_at)
			 VALUES (?, ?, ?, ?, ?, ?, ?, ?)
			 ON CONFLICT (b2_key) DO UPDATE SET
			 	title = excluded.title,
			 	author = excluded.author,
			 	aired_on = excluded.aired_on,
			 	size = excluded.size,
			 	synced_at = excluded.synced_at,
			 	missing_at = NULL,
			 	updated_at = excluded.updated_at`
			)
			.bind(clip.key, clip.name, clip.title, clip.author, clip.airedOn, clip.size, runAt, runAt)
	);

	// D1 caps how much one batch may do, so the writes go in chunks. Sequential by design: a
	// failure should stop the run rather than leave half the rows in an ambiguous state.
	for (let index = 0; index < statements.length; index += 50) {
		// eslint-disable-next-line no-await-in-loop
		await db.batch(statements.slice(index, index + 50));
	}

	await db
		.prepare('UPDATE clips SET missing_at = ? WHERE missing_at IS NULL AND synced_at < ?')
		.bind(runAt, runAt)
		.run();

	return found.length;
}

export async function handleClipsList(): Promise<Response> {
	try {
		const { results } = await env.DB.prepare(
			`SELECT name, title, author, aired_on AS airedOn, size, b2_key AS b2Key
			 FROM clips
			 WHERE missing_at IS NULL
			 ORDER BY aired_on DESC, name DESC`
		).all<ClipRow>();

		return Response.json(
			results.map((row) => ({
				name: row.name,
				url: b2ObjectURL(row.b2Key),
				size: row.size,
				title: row.title,
				author: row.author,
				airedOn: row.airedOn
			})),
			{ headers: { 'Cache-Control': 'public, max-age=300, stale-while-revalidate=3600' } }
		);
	} catch (error) {
		console.error('D1 clips list failed:', error);
		return new Response(null, { status: 503 });
	}
}

/** POST, and only from behind Cloudflare Access (or localhost): it lists the bucket and writes D1. */
export async function handleClipsSync(request: Request): Promise<Response> {
	if (request.method !== 'POST') {
		return new Response(null, { status: 405 });
	}
	if (!(await isAccessAuthorized(request))) {
		return new Response(null, { status: 403 });
	}
	try {
		const count = await syncClips(env.DB);
		if (count === null) {
			return Response.json({ synced: 0, error: 'b2 listing failed' }, { status: 502 });
		}
		return Response.json({ synced: count });
	} catch (error) {
		console.error('clips sync failed:', error);
		return new Response(null, { status: 503 });
	}
}
