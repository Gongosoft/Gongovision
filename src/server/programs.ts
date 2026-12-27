import { env } from 'cloudflare:workers';
import { episodeCode } from '@/utils/format.ts';
import { MIN_QUERY_LENGTH, normalizeQuery } from '@/utils/search.ts';
import type {
	Episode,
	Program,
	ProgramListResponse,
	ProgramSearchHit,
	ProgramSearchResponse,
	Tag
} from '@/types/program.d.ts';

/** AI Search's ceiling per request; the catalogue is ~320 programs, so this is plenty. */
const MAX_RESULTS = 50;
/**
 * Semantic-only hits below this vector score are noise.
 *
 * The documents are a title, a few tags and a year, so their embeddings are vague: a handful of
 * sparse ones ('Civil Defivil', 'Silicon Mountain Training') score 0.5–0.6 against almost any
 * query. Measured on the live index; revisit once enrichment adds overviews to the documents.
 */
const SEMANTIC_FLOOR = 0.5;
/** Suggestions, not results: a few are useful, a page of them buries the real matches. */
const MAX_SEMANTIC = 12;

interface ProgramRow {
	id: number;
	slug: string;
	title: string;
	aliases: string | null;
	year: number | null;
	yearLabel: string | null;
	overview: string | null;
	runtimeMin: number | null;
}

/**
 * The whole catalogue in one response: programs, the tag vocabulary and who carries which tag.
 *
 * It is a few tens of kilobytes, so the client filters, facets and sorts it locally for free;
 * only free-text search goes back to the server.
 */
export async function handleProgramList(): Promise<Response> {
	try {
		const [programResult, tagResult, linkResult] = await env.DB.batch([
			env.DB.prepare(
				`SELECT id, slug, title, aliases, year, year_label AS yearLabel, overview,
				        runtime_min AS runtimeMin
				 FROM vod_programs
				 ORDER BY title COLLATE NOCASE`
			),
			env.DB.prepare(
				`SELECT id, name, tag_group AS "group", group_position AS groupPosition, position
				 FROM vod_tags
				 ORDER BY group_position, position`
			),
			env.DB.prepare('SELECT program_id AS programId, tag_id AS tagId FROM vod_program_tags')
		]);

		const tagIds = new Map<number, number[]>();
		for (const { programId, tagId } of (linkResult?.results ?? []) as { programId: number; tagId: number }[]) {
			const ids = tagIds.get(programId) ?? [];
			ids.push(tagId);
			tagIds.set(programId, ids);
		}

		const programs = ((programResult?.results ?? []) as ProgramRow[]).map((row): Program => ({
			id: row.id,
			slug: row.slug,
			title: row.title,
			aliases: row.aliases?.split('\n').filter(Boolean) ?? [],
			year: row.year,
			yearLabel: row.yearLabel,
			overview: row.overview,
			runtimeMin: row.runtimeMin,
			tagIds: tagIds.get(row.id) ?? []
		}));

		return Response.json({ tags: (tagResult?.results ?? []) as Tag[], programs } satisfies ProgramListResponse, {
			headers: { 'Cache-Control': 'public, max-age=300, stale-while-revalidate=86400' }
		});
	} catch (error) {
		console.error('D1 program list failed:', error);
		return new Response(null, { status: 503 });
	}
}

const EPISODES_PATH = '/programs/episodes/';

/** One series' episodes. Not part of the catalogue: all of them together are megabytes. */
export async function handleProgramEpisodes(request: Request): Promise<Response> {
	const slug = new URL(request.url).pathname.slice(EPISODES_PATH.length);
	try {
		const { results } = await env.DB.prepare(
			`SELECT e.season, e.number, e.title, e.overview, e.aired_on AS airedOn, e.trickplay
			 FROM vod_episodes e
			 JOIN vod_programs p ON p.id = e.program_id
			 WHERE p.slug = ?
			 ORDER BY e.season, e.number`
		)
			.bind(slug)
			.all<Omit<Episode, 'code' | 'trickplay'> & { trickplay: string | null }>();
		const episodes = results.map((row): Episode => ({
			season: row.season,
			number: row.number,
			title: row.title,
			overview: row.overview,
			airedOn: row.airedOn,
			code: episodeCode(row.season, row.number),
			trickplay: row.trickplay ? (JSON.parse(row.trickplay) as Episode['trickplay']) : null
		}));
		return Response.json(episodes, {
			headers: { 'Cache-Control': 'public, max-age=300, stale-while-revalidate=86400' }
		});
	} catch (error) {
		console.error('D1 episode list failed:', error);
		return new Response(null, { status: 503 });
	}
}

/** `<slug>.md` -> `<slug>`; D1 rows also carry the raw id as `row_id` metadata, which wins. */
function slugOf(item: { key: string; metadata?: Record<string, unknown> }): string {
	const rowId = item.metadata?.row_id;
	return typeof rowId === 'string' && rowId !== '' ? rowId : item.key.replace(/\.md$/, '');
}

const NO_STORE = { 'Cache-Control': 'no-store' };

/**
 * Ranked program slugs for a free-text query, from the `gongo-programs` AI Search instance.
 *
 * Every uncached call is a billed query, so: the client only sends normalised queries (one cache
 * entry per distinct search), successful answers are cached at the edge for an hour, and uncached
 * requests are rate limited per IP. A failure is a 503 the client answers with local matching.
 */
export async function handleProgramSearch(request: Request): Promise<Response> {
	const query = normalizeQuery(new URL(request.url).searchParams.get('q') ?? '');
	if (query.length < MIN_QUERY_LENGTH) {
		return Response.json({ query, results: [] } satisfies ProgramSearchResponse, {
			status: 400,
			headers: NO_STORE
		});
	}

	const { success } = await env.SEARCH_RATE_LIMIT.limit({
		key: request.headers.get('CF-Connecting-IP') ?? 'local'
	});
	if (!success) {
		return new Response(null, { status: 429, headers: { ...NO_STORE, 'Retry-After': '60' } });
	}

	try {
		const { chunks } = await env.PROGRAM_SEARCH.search({
			query,
			ai_search_options: {
				retrieval: { max_num_results: MAX_RESULTS, metadata_only: true, return_on_failure: false }
			}
		});

		// A long document can come back as several chunks; the first (best-ranked) one counts.
		const seen = new Set<string>();
		const keyword: ProgramSearchHit[] = [];
		const semantic: ProgramSearchHit[] = [];
		let keywordVector = 0;
		for (const { item, score, scoring_details: details } of chunks) {
			const slug = slugOf(item);
			if (seen.has(slug)) {
				continue;
			}
			seen.add(slug);
			if (details?.keyword_score !== undefined || details?.vector_score === undefined) {
				keyword.push({ slug, match: 'keyword', score });
				keywordVector = Math.max(keywordVector, details?.vector_score ?? 0);
			} else {
				semantic.push({ slug, match: 'semantic', score: details.vector_score });
			}
		}

		// A semantic-only hit has to look at least as similar as the best real match does.
		const bar = Math.max(SEMANTIC_FLOOR, keywordVector);
		const suggestions = semantic
			.filter((hit) => hit.score >= bar)
			.toSorted((a, b) => b.score - a.score)
			.slice(0, MAX_SEMANTIC);

		return Response.json({ query, results: [...keyword, ...suggestions] } satisfies ProgramSearchResponse, {
			headers: { 'Cache-Control': 'public, max-age=3600, stale-while-revalidate=86400' }
		});
	} catch (error) {
		console.error('AI Search program search failed:', error);
		return new Response(null, { status: 503, headers: NO_STORE });
	}
}
