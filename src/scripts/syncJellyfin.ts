/**
 * Make the show library on /vods from the 'gongo' Jellyfin collection.
 *
 * vp run sync:jellyfin --dry-run   # only report what would be added and removed
 * vp run sync:jellyfin             # images into the repo, the library into the local D1
 * vp run sync:jellyfin --remote    # the same, plus trickplay to R2 and the library to the production D1
 *
 * The collection is the only source: shows, tags and descriptions that are not in it are removed.
 * Safe to re-run: images and trickplay are only made again when their source changed.
 *
 * Images: src/assets/images/programs/<slug>/{poster,backdrop,backdrop-2,...,logo,thumb}.avif. An image
 * of the same name put there by hand in another format is left alone.
 *
 * Trickplay: Jellyfin's own JPGs, since converting them to AVIF blurs them, as R2
 * programs/<slug>/trickplay-<version>-<n>.jpg, described in trickplay.json. For a series it is per
 * episode, in programs/<slug>/<s01e02>/ and described in D1 (vod_episodes), where the production
 * database is what says which are uploaded already.
 *
 * Episodes: TheTVDB's guide, which the series' NFO links to, plus the files in the library.
 */
import sharp from 'sharp';
import pLimit from 'p-limit';
import { tmpdir } from 'node:os';
import { promisify } from 'node:util';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { getPlatformProxy } from 'wrangler';
import { execFile } from 'node:child_process';
import { episodeCode } from '@/utils/format.ts';
import { buildSearchText } from '@/utils/search.ts';
import { setTimeout as sleep } from 'node:timers/promises';
import { basename, dirname, extname, join, relative } from 'node:path';
import { mkdir, mkdtemp, readFile, rm, rmdir, writeFile } from 'node:fs/promises';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { guideURL, mergeEpisodes, parseEpisodeNFO, parseEpisodeRange, parseGuide } from '@/lib/vods/episodes.ts';
import { aliasesOf, folderSlug, nfoFromLibrary, parseCollection, parseFolder, parseNFO } from '@/lib/vods/jellyfin.ts';
import type { LibraryRow, NFO } from '@/lib/vods/jellyfin.ts';
import type { Episode, EpisodeRange } from '@/lib/vods/episodes.ts';
import type { EpisodeTrickplay, Trickplay } from '@/types/program.d.ts';

const APPDATA = process.env.JELLYFIN_APPDATA ?? '/mnt/server-appdata/jellyfin';
const MEDIA = process.env.JELLYFIN_MEDIA ?? '/mnt/server-data/media';
const COLLECTION = join(APPDATA, 'data/collections/gongo [boxset]/collection.xml');
const LIBRARY_DB = join(APPDATA, 'data/jellyfin.db');

const IMAGES_DIR = join(import.meta.dirname, '../assets/images/programs');
const TRICKPLAY_FILE = join(IMAGES_DIR, 'trickplay.json');
const SOURCES_FILE = join(IMAGES_DIR, 'sources.json');

const DATABASE = 'gongo';
/** albums and comics have nothing to show on a stream */
const SKIPPED = /^\/data\/media\/(?:music|literature)\//;

/** Bump after changing IMAGES, so everything is made again. */
const SETTINGS_VERSION = 1;
const IMAGES = {
	poster: { width: 400, height: 600, quality: 50 },
	backdrop: { width: 1280, height: 720, quality: 45 },
	logo: { width: 500, height: 200, quality: 60 },
	thumb: { width: 640, height: 360, quality: 50 }
} as const;
type ImageKind = keyof typeof IMAGES;
/** what Jellyfin calls each kind; an item can have several backdrops */
const SOURCE_NAMES: Record<ImageKind, RegExp> = {
	poster: /^poster$/,
	backdrop: /^backdrop\d*$/,
	logo: /^logo$/,
	thumb: /^(?:landscape|thumb)$/
};
const OUTPUT_NAME = /^(?:poster|backdrop(?:-\d+)?|logo|thumb)\.avif$/;

interface Item {
	slug: string;
	title: string;
	year: number | null;
	nfo: NFO;
	/** where the media is, on this machine: a folder for a series, a video for anything else */
	path: string;
	art: { kind: ImageKind; /** without extension */ name: string; source: string }[];
}

const flags = new Set(process.argv.slice(2));
const remote = flags.delete('--remote');
const dryRun = flags.delete('--dry-run');
if (flags.size > 0) {
	throw new Error(`unknown option ${[...flags].join(' ')}; expected --dry-run or --remote`);
}

const run = promisify(execFile);
async function wrangler(...args: string[]): Promise<string> {
	const { stdout } = await run('vp', ['exec', 'wrangler', ...args], { maxBuffer: 64 * 1024 * 1024 });
	return stdout;
}

function sql(value: string | number | null): string {
	if (typeof value === 'number') {
		return String(value);
	}
	return value ? `'${value.replaceAll("'", "''")}'` : 'NULL';
}

async function execute(statements: string[], dir: string): Promise<void> {
	if (statements.length === 0) {
		return;
	}
	const file = join(dir, 'statements.sql');
	await writeFile(file, `${statements.join('\n')}\n`);
	await Promise.all(
		(remote ? ['--local', '--remote'] : ['--local']).map(async (where) =>
			wrangler('d1', 'execute', DATABASE, where, '--yes', '--file', file)
		)
	);
}

/** a path inside Jellyfin's container -> the same file here */
function hostPath(path: string): string {
	return path
		.replace(/^\/data\/media\//, `${MEDIA}/`)
		.replace(/^\/config\/metadata\//, `${join(APPDATA, 'metadata')}/`);
}

function readJSON<T>(file: string, fallback: T): T {
	return existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as T) : fallback;
}

/** with sorted keys, so a re-run only changes the lines that changed */
function writeJSON(file: string, data: Map<string, unknown>): void {
	const sorted = Object.fromEntries([...data].toSorted(([a], [b]) => (a < b ? -1 : 1)));
	// synchronous, so parallel jobs cannot write over each other
	writeFileSync(file, `${JSON.stringify(sorted, null, '\t')}\n`);
}

/** changes when any of the files, or how they are converted, does */
function fingerprint(files: string[]): string {
	const hash = createHash('sha256').update(String(SETTINGS_VERSION));
	for (const file of files) {
		const { size, mtimeMs } = statSync(file);
		hash.update(`\n${basename(file)} ${size} ${Math.floor(mtimeMs)}`);
	}
	return hash.digest('hex').slice(0, 12);
}

// ------------------------------------------------------------------ the collection

// immutable, as Jellyfin may be running and this must never lock its database
const db = new DatabaseSync(new URL(`file://${LIBRARY_DB}?immutable=1`), { readOnly: true });

/** not everything has a .nfo file, but Jellyfin's database has the same */
function loadNFO(file: string | undefined, containerPath: string): NFO {
	if (file) {
		return parseNFO(readFileSync(file, 'utf8'));
	}
	const row = db
		.prepare(
			`SELECT b.Type, b.Name, b.OriginalTitle, b.ProductionYear, b.Overview, b.RunTimeTicks, b.Genres, b.Tags,
			 (SELECT Path FROM BaseItemImageInfos WHERE ItemId = b.Id AND ImageType = 0) AS Poster
			 FROM BaseItems b WHERE b.Path = ?`
		)
		.get(containerPath) as LibraryRow | undefined;
	return row ? nfoFromLibrary(row) : parseNFO('<movie></movie>');
}

function loadItem(containerPath: string): Item | null {
	const path = hostPath(containerPath);
	if (!existsSync(path)) {
		console.warn(`missing: ${containerPath}`);
		return null;
	}
	const series = statSync(path).isDirectory();
	const folder = series ? path : dirname(path);
	const nfoFile = (
		series ? [join(path, 'tvshow.nfo')] : [`${path.slice(0, -extname(path).length)}.nfo`, join(folder, 'movie.nfo')]
	).find((file) => existsSync(file));
	const nfo = loadNFO(nfoFile, containerPath);

	const art: Item['art'] = [];
	// Jellyfin keeps an item's images together, and the NFO only names some of them.
	const artDir = nfo.poster && dirname(hostPath(nfo.poster));
	if (artDir && existsSync(artDir)) {
		const files = readdirSync(artDir)
			.filter((file) => /\.(?:jpe?g|png|webp|avif)$/i.test(file))
			.toSorted((a, b) => a.localeCompare(b, undefined, { numeric: true }));
		for (const kind of Object.keys(IMAGES) as ImageKind[]) {
			const matching = files.filter((file) => SOURCE_NAMES[kind].test(file.slice(0, -extname(file).length)));
			for (const [position, file] of matching.slice(0, kind === 'backdrop' ? undefined : 1).entries()) {
				art.push({
					kind,
					name: position === 0 ? kind : `${kind}-${position + 1}`,
					source: join(artDir, file)
				});
			}
		}
	}
	const name = basename(folder);
	const fallback = parseFolder(name);
	return {
		slug: folderSlug(name) ?? `x${createHash('sha256').update(name).digest('hex').slice(0, 8)}`,
		title: nfo.title ? parseFolder(nfo.title).title : fallback.title,
		year: nfo.year ?? fallback.year,
		nfo,
		path,
		art
	};
}

// ------------------------------------------------------------------ images

/** Convert an item's images; returns how many were written. */
async function syncImages({ slug, art }: Item): Promise<number> {
	const dir = join(IMAGES_DIR, slug);
	await mkdir(dir, { recursive: true });
	const present = readdirSync(dir);
	const wanted = new Set(art.map(({ name }) => `${name}.avif`));
	await Promise.all(
		present
			.filter((file) => OUTPUT_NAME.test(file) && !wanted.has(file))
			.map(async (file) => rm(join(dir, file), { force: true }))
	);
	const written = await Promise.all(
		art.map(async ({ kind, name, source }) => {
			const { width, height, quality } = IMAGES[kind];
			const output = join(dir, `${name}.avif`);
			if (present.some((file) => file.startsWith(`${name}.`) && file !== `${name}.avif`)) {
				return false;
			}
			const image = sharp(source);
			if (kind === 'logo') {
				// logos come with uneven transparent margins, which would throw off their alignment
				image.trim();
			}
			await image
				.resize({ width, height, fit: kind === 'logo' ? 'inside' : 'cover', withoutEnlargement: true })
				.avif({ quality, effort: 6 })
				.toFile(output);
			return true;
		})
	);
	return written.filter(Boolean).length;
}

// ------------------------------------------------------------------ trickplay

interface TrickplayInfo {
	Width: number;
	Height: number;
	TileWidth: number;
	TileHeight: number;
	ThumbnailCount: number;
	Interval: number;
}

/** Trickplay sheets for a video, and how to read them, which only Jellyfin's database says. */
function findTrickplay(video: string): { files: string[]; info: TrickplayInfo } | null {
	const dir = `${video.slice(0, -extname(video).length)}.trickplay`;
	if (!existsSync(dir)) {
		return null;
	}
	const info = db
		.prepare(
			`SELECT t.* FROM TrickplayInfos t JOIN BaseItems b ON b.Id = t.ItemId
			 WHERE b.Path = ? ORDER BY t.Width LIMIT 1`
		)
		.get(`/data/media/${relative(MEDIA, video)}`) as TrickplayInfo | undefined;
	if (!info) {
		return null;
	}
	const sheets = join(dir, `${info.Width} - ${info.TileWidth}x${info.TileHeight}`);
	const files = Array.from(
		{ length: Math.ceil(info.ThumbnailCount / (info.TileWidth * info.TileHeight)) },
		(_, index) => join(sheets, `${index}.jpg`)
	);
	return files.length > 0 && files.every((file) => existsSync(file)) ? { files, info } : null;
}

function describeTrickplay({ files, info }: { files: string[]; info: TrickplayInfo }): Trickplay {
	return {
		version: fingerprint(files),
		count: info.ThumbnailCount,
		interval: info.Interval / 1000,
		width: info.Width,
		height: info.Height,
		columns: info.TileWidth,
		rows: info.TileHeight
	};
}

const uploadLimit = pLimit(8);

/** R2 has the odd hiccup, and one in thousands of uploads shouldn't end the run. */
async function retry<T>(action: () => Promise<T>, attempts = 5): Promise<T> {
	try {
		return await action();
	} catch (error) {
		if (attempts <= 1) {
			throw error;
		}
		await sleep(2000);
		return retry(action, attempts - 1);
	}
}

const sheetKey = (slug: string, version: string, index: number): string =>
	`programs/${slug}/trickplay-${version}-${index}.jpg`;

async function uploadTrickplay(bucket: R2Bucket, slug: string, version: string, files: string[]): Promise<void> {
	await Promise.all(
		files.map(async (file, index) =>
			uploadLimit(async () => {
				const sheet = await readFile(file);
				await retry(async () =>
					bucket.put(sheetKey(slug, version, index), new Uint8Array(sheet).buffer, {
						httpMetadata: { contentType: 'image/jpeg', cacheControl: 'public, max-age=31536000, immutable' }
					})
				);
			})
		)
	);
}

async function removeTrickplay(
	bucket: R2Bucket,
	slug: string,
	{ version, count, columns, rows }: Trickplay
): Promise<void> {
	await bucket.delete(
		Array.from({ length: Math.ceil(count / (columns * rows)) }, (_, index) => sheetKey(slug, version, index))
	);
}

// ------------------------------------------------------------------ episodes

interface EpisodeFile {
	path: string;
	range: EpisodeRange;
}

interface Series {
	item: Item;
	files: EpisodeFile[];
	/** null when the guide couldn't be fetched, so what is stored has to stay */
	episodes: Episode[] | null;
}

async function fetchGuide(url: string, dir: string): Promise<Episode[]> {
	const response = await fetch(url, { signal: AbortSignal.timeout(60_000) });
	if (!response.ok) {
		throw new Error(`HTTP ${response.status}`);
	}
	const zip = join(dir, `${createHash('sha256').update(url).digest('hex')}.zip`);
	await writeFile(zip, new Uint8Array(await response.arrayBuffer()));
	const { stdout } = await run('unzip', ['-p', zip, 'en.xml'], { maxBuffer: 64 * 1024 * 1024 });
	return parseGuide(stdout);
}

async function loadSeries(item: Item, dir: string): Promise<Series> {
	const videos = readdirSync(item.path, { recursive: true, encoding: 'utf8' })
		.filter((file) => /\.(?:mkv|mp4|webm|avi|m4v|ts|mov|mpg)$/i.test(file))
		.toSorted();
	const files = videos.flatMap((file): EpisodeFile[] => {
		const range = parseEpisodeRange(file);
		if (!range) {
			console.warn(`no episode number, left out: ${item.slug}: ${basename(file)}`);
			return [];
		}
		return [{ path: join(item.path, file), range }];
	});

	const nfoFile = join(item.path, 'tvshow.nfo');
	const url = existsSync(nfoFile) ? guideURL(readFileSync(nfoFile, 'utf8')) : null;
	try {
		const guide = url ? await fetchGuide(url, dir) : [];
		const local = files.map(({ path, range }) => {
			const nfo = `${path.slice(0, -extname(path).length)}.nfo`;
			return { range, details: existsSync(nfo) ? parseEpisodeNFO(readFileSync(nfo, 'utf8')) : null };
		});
		return { item, files, episodes: mergeEpisodes(guide, local) };
	} catch (error) {
		// without the address, which has an API key in it
		console.warn(`no episode guide for ${item.slug}, its episodes stay as they were: ${(error as Error).name}`);
		return { item, files, episodes: null };
	}
}

const programId = (slug: string): string => `(SELECT id FROM vod_programs WHERE slug = ${sql(slug)})`;

/** Only touches rows that changed: D1 bills every written one. */
function episodesSQL({ item: { slug }, episodes }: Series): string[] {
	if (!episodes) {
		return [];
	}
	const seasons = Map.groupBy(episodes, ({ season }) => season);
	return [
		`DELETE FROM vod_episodes WHERE program_id = ${programId(slug)}
		 AND season NOT IN (${[...seasons.keys()].join(', ')});`,
		...[...seasons].map(
			([season, list]) =>
				`DELETE FROM vod_episodes WHERE program_id = ${programId(slug)} AND season = ${season}
				 AND number NOT IN (${list.map(({ number }) => number).join(', ')});`
		),
		...episodes.map(
			({ season, number, title, overview, airedOn }) =>
				`INSERT INTO vod_episodes (program_id, season, number, title, overview, aired_on)
				 VALUES (${programId(slug)}, ${season}, ${number}, ${sql(title)}, ${sql(overview)}, ${sql(airedOn)})
				 ON CONFLICT (program_id, season, number) DO UPDATE
				 SET title = excluded.title, overview = excluded.overview, aired_on = excluded.aired_on
				 WHERE title IS NOT excluded.title OR overview IS NOT excluded.overview
				 OR aired_on IS NOT excluded.aired_on;`
		)
	];
}

interface StoredTrickplay {
	slug: string;
	season: number;
	number: number;
	trickplay: EpisodeTrickplay | null;
}

const trickplaySQL = ({ slug, season, number, trickplay: preview }: StoredTrickplay): string =>
	`UPDATE vod_episodes SET trickplay = ${sql(preview && JSON.stringify(preview))}
	 WHERE program_id = ${programId(slug)} AND season = ${season} AND number = ${number};`;

/** what the production database says is in R2 */
async function storedTrickplay(): Promise<StoredTrickplay[]> {
	const output = await wrangler(
		'd1',
		'execute',
		DATABASE,
		'--remote',
		'--json',
		'--command',
		`SELECT p.slug, e.season, e.number, e.trickplay FROM vod_episodes e
		 JOIN vod_programs p ON p.id = e.program_id WHERE e.trickplay IS NOT NULL`
	);
	const [result] = JSON.parse(output) as [
		{ results: (Omit<StoredTrickplay, 'trickplay'> & { trickplay: string })[] }
	];
	return result.results.map(({ slug, season, number, trickplay: preview }) => ({
		slug,
		season,
		number,
		trickplay: JSON.parse(preview) as EpisodeTrickplay
	}));
}

/** how many videos are uploaded between writes to D1, which is what an interrupted run can lose */
const TRICKPLAY_BATCH = 60;

async function syncEpisodeTrickplay(
	bucket: R2Bucket,
	series: Series[],
	stored: StoredTrickplay[],
	dir: string
): Promise<void> {
	const known = new Map(stored.map((row) => [`${row.slug}/${episodeCode(row.season, row.number)}`, row]));
	const seen = new Set<string>();
	/** R2 folder -> what was in it */
	const outdated = new Map<string, EpisodeTrickplay>();
	const jobs: { slug: string; range: EpisodeRange; files: string[]; next: EpisodeTrickplay }[] = [];

	for (const { item, files } of series) {
		for (const { path, range } of files) {
			const found = findTrickplay(path);
			const folder = episodeCode(range.season, range.first);
			// two versions of an episode: the first one counts
			if (!found || seen.has(`${item.slug}/${folder}`)) {
				continue;
			}
			for (let number = range.first; number <= range.last; number += 1) {
				seen.add(`${item.slug}/${episodeCode(range.season, number)}`);
			}
			const next = { folder, ...describeTrickplay(found) };
			const previous = known.get(`${item.slug}/${folder}`)?.trickplay;
			if (previous?.version !== next.version) {
				jobs.push({ slug: item.slug, range, files: found.files, next });
				if (previous) {
					outdated.set(`${item.slug}/${previous.folder}`, previous);
				}
			}
		}
	}
	const gone = stored.filter(({ slug, season, number }) => !seen.has(`${slug}/${episodeCode(season, number)}`));
	for (const { slug, trickplay: preview } of gone) {
		if (preview) {
			outdated.set(`${slug}/${preview.folder}`, preview);
		}
	}
	// the local database learns what production has, too
	await execute(
		[
			...stored.map(trickplaySQL),
			...gone.map(({ slug, season, number }) => trickplaySQL({ slug, season, number, trickplay: null }))
		],
		dir
	);

	console.log(`${jobs.length} episode previews to upload`);
	for (let start = 0; start < jobs.length; start += TRICKPLAY_BATCH) {
		const batch = jobs.slice(start, start + TRICKPLAY_BATCH);
		// eslint-disable-next-line no-await-in-loop -- D1 is only told about a batch once it is uploaded
		await Promise.all(
			batch.map(async ({ slug, files, next }) =>
				uploadTrickplay(bucket, `${slug}/${next.folder}`, next.version, files)
			)
		);
		const rows = batch.flatMap(({ slug, range, next }) =>
			Array.from({ length: range.last - range.first + 1 }, (_, index) => ({
				slug,
				season: range.season,
				number: range.first + index,
				trickplay: next
			}))
		);
		// eslint-disable-next-line no-await-in-loop
		await execute(rows.map(trickplaySQL), dir);
		console.log(`${start + batch.length}/${jobs.length} episode previews uploaded`);
	}
	await Promise.all([...outdated].map(async ([path, preview]) => removeTrickplay(bucket, path, preview)));
}

// ------------------------------------------------------------------ the library in D1

function tagsOf({ nfo, year }: Item): { group: string; name: string }[] {
	return [
		{ group: 'Type', name: nfo.kind },
		...nfo.genres.map((name) => ({ group: 'Genre', name })),
		...(year ? [{ group: 'Decade', name: `${Math.floor(year / 10)}0s` }] : [])
	];
}

/** Everything that turns whatever is in the library tables into exactly these items. */
function librarySQL(library: Item[]): string {
	const groups = ['Type', 'Genre', 'Decade'];
	const tags = new Map(library.flatMap(tagsOf).map((tag) => [`${tag.group}\n${tag.name}`, tag]));
	const names = [...tags.values()].toSorted((a, b) => a.name.localeCompare(b.name));

	return [
		`DELETE FROM vod_programs WHERE slug NOT IN (${library.map(({ slug }) => sql(slug)).join(', ')});`,
		'DELETE FROM vod_tags;',
		...names.map(
			({ group, name }, position) =>
				`INSERT INTO vod_tags (tag_group, group_position, name, position)
				 VALUES (${sql(group)}, ${groups.indexOf(group)}, ${sql(name)}, ${position});`
		),
		...library.map(({ slug, title, year, nfo }) => {
			const aliases = aliasesOf(title, [nfo.originalTitle]);
			const row = {
				title: sql(title),
				aliases: sql(aliases.join('\n')),
				search_text: sql(buildSearchText(title, ...aliases, ...nfo.keywords)),
				year: sql(year),
				year_label: sql(year && String(year)),
				overview: sql(nfo.plot),
				runtime_min: sql(nfo.runtimeMin),
				updated_at: 'unixepoch() * 1000'
			};
			const columns = Object.keys(row);
			return `INSERT INTO vod_programs (slug, ${columns.join(', ')}) VALUES (${sql(slug)}, ${Object.values(row).join(', ')})
				 ON CONFLICT (slug) DO UPDATE SET ${columns.map((column) => `${column} = excluded.${column}`).join(', ')};`;
		}),
		...library.flatMap((item) =>
			tagsOf(item).map(
				({ group, name }) =>
					`INSERT INTO vod_program_tags (program_id, tag_id)
					 SELECT p.id, t.id FROM vod_programs p, vod_tags t
					 WHERE p.slug = ${sql(item.slug)} AND t.tag_group = ${sql(group)} AND t.name = ${sql(name)};`
			)
		)
	].join('\n');
}

// ------------------------------------------------------------------ run

const paths = parseCollection(await readFile(COLLECTION, 'utf8')).filter((path) => !SKIPPED.test(path));
const items = paths.flatMap((path) => loadItem(path) ?? []);
// Items that can't be found are removed from the site, so a share that isn't mounted must not count.
if (items.length < paths.length * 0.9) {
	throw new Error(`only ${items.length} of ${paths.length} videos were found under ${MEDIA}; is it mounted?`);
}
const bySlug = new Map(items.map((item) => [item.slug, item]));
if (bySlug.size < items.length) {
	const clashes = items.filter((item) => bySlug.get(item.slug) !== item).map(({ path }) => path);
	throw new Error(`two folders have the same slug: ${clashes.join(', ')}`);
}

const sources = new Map(Object.entries(readJSON<Record<string, string>>(SOURCES_FILE, {})));
const trickplay = new Map(Object.entries(readJSON<Record<string, Trickplay>>(TRICKPLAY_FILE, {})));
const added = items.filter(({ slug }) => !sources.has(slug));
const dropped = [...sources.keys()].filter((slug) => !bySlug.has(slug));
console.log(`${items.length} videos in the collection, ${added.length} new, ${dropped.length} gone`);

if (dryRun) {
	for (const { slug, title } of added) {
		console.log(`+ ${slug} (${title})`);
	}
	for (const slug of dropped) {
		console.log(`- ${slug}`);
	}
	// eslint-disable-next-line unicorn/no-process-exit -- a script, and everything below writes
	process.exit();
}

await mkdir(IMAGES_DIR, { recursive: true });
let written = 0;
const imageLimit = pLimit(4);
await Promise.all(
	items.map(async (item) =>
		imageLimit(async () => {
			const version = fingerprint(item.art.map(({ source }) => source));
			if (sources.get(item.slug) === version && existsSync(join(IMAGES_DIR, item.slug))) {
				return;
			}
			const count = await syncImages(item);
			written += count;
			sources.set(item.slug, version);
		})
	)
);
await Promise.all(
	dropped.map(async (slug) => {
		const dir = join(IMAGES_DIR, slug);
		const files = existsSync(dir) ? readdirSync(dir).filter((file) => OUTPUT_NAME.test(file)) : [];
		await Promise.all(files.map(async (file) => rm(join(dir, file), { force: true })));
		// anything put there by hand stays
		if (existsSync(dir) && readdirSync(dir).length === 0) {
			await rmdir(dir);
		}
		sources.delete(slug);
	})
);
writeJSON(SOURCES_FILE, sources);
console.log(`${written} images written`);

const temp = await mkdtemp(join(tmpdir(), 'jellyfin-'));
try {
	const guideLimit = pLimit(4);
	const series = await Promise.all(
		items
			.filter(({ nfo }) => nfo.kind === 'Series')
			.map(async (item) => guideLimit(async () => loadSeries(item, temp)))
	);
	// before the update, which forgets the episodes of removed shows
	const stored = remote ? await storedTrickplay() : [];
	await execute([librarySQL(items), ...series.flatMap(episodesSQL)], temp);
	const listed = series.reduce((sum, { episodes }) => sum + (episodes?.length ?? 0), 0);
	console.log(`library and ${listed} episodes updated in ${remote ? 'the local and production D1' : 'the local D1'}`);

	if (remote) {
		await wrangler('ai-search', 'jobs', 'create', 'gongo-programs');
		console.log('AI Search is re-indexing the library');

		// the R2 binding is remote in development too, so this is the production bucket
		const { env, dispose } = await getPlatformProxy<Env>();
		try {
			let uploaded = 0;
			await Promise.all(
				items.map(async (item) => {
					const { slug } = item;
					// a series has them per episode instead
					const found = item.nfo.kind === 'Series' ? null : findTrickplay(item.path);
					const previous = trickplay.get(slug);
					if (!found) {
						if (previous) {
							await removeTrickplay(env.R2, slug, previous);
							trickplay.delete(slug);
						}
						return;
					}
					const next = describeTrickplay(found);
					if (previous?.version === next.version) {
						return;
					}
					await uploadTrickplay(env.R2, slug, next.version, found.files);
					if (previous) {
						await removeTrickplay(env.R2, slug, previous);
					}
					trickplay.set(slug, next);
					uploaded += 1;
					// kept up to date as it goes, so an interrupted run does not start over
					writeJSON(TRICKPLAY_FILE, trickplay);
				})
			);
			await Promise.all(
				[...trickplay]
					.filter(([slug]) => !bySlug.has(slug))
					.map(async ([slug, previous]) => {
						await removeTrickplay(env.R2, slug, previous);
						trickplay.delete(slug);
					})
			);
			writeJSON(TRICKPLAY_FILE, trickplay);
			console.log(`${uploaded} trickplay previews uploaded, ${trickplay.size} in total`);
			await syncEpisodeTrickplay(env.R2, series, stored, temp);
		} finally {
			await dispose();
		}
	}
} finally {
	await rm(temp, { recursive: true, force: true });
}
