import { computed } from 'vue';
import { get } from '@vueuse/core';
import { useVODs } from '@/composables/useVODs.ts';
import { fuzzyScore, matchesText } from '@/utils/search.ts';
import { useProgramCatalog, useProgramSearch } from '@/composables/usePrograms.ts';
import type { Ref, ShallowRef } from 'vue';
import type { VOD, VODProgram } from '@/types/vod.d.ts';
import type { SettledSearch } from '@/composables/usePrograms.ts';
import type { Program, Tag, TagGroup } from '@/types/program.d.ts';

/** One stretch of a VOD that shows a program. */
export interface ProgramAppearance {
	vod: VOD;
	startS: number;
	endS: number;
	episode: string | null;
	/** `s01e02` when it is known exactly */
	episodeCode: string | null;
}

export interface ProgramEntry {
	program: Program;
	/** the Type tags, eg. 'Series' or 'Special · VHS tape' */
	kind: string | null;
	/** every tag, in vocabulary order */
	tags: Tag[];
	/** newest stream first, then playback order */
	appearances: ProgramAppearance[];
	/** seconds on screen across every appearance */
	screenTime: number;
	/** at least one appearance is in a playable VOD */
	watchable: boolean;
	/** title without leading punctuation or an article, for A–Z sorting */
	sortTitle: string;
}

export interface StreamEntry {
	vod: VOD;
	/** the segments that made this stream match; empty when nothing is being filtered */
	matches: VODProgram[];
	/** relevance position; lower is better */
	rank: number;
}

export const SHOW_SORTS = {
	relevance: 'Relevance',
	title: 'Title',
	year: 'Year',
	appearances: 'Plays'
} as const;

export const STREAM_SORTS = {
	relevance: 'Relevance',
	date: 'Date',
	length: 'Length'
} as const;

export type ShowSort = keyof typeof SHOW_SORTS;
export type StreamSort = keyof typeof STREAM_SORTS;
export type SortOrder = 'asc' | 'desc';

/** what each order puts first */
export const SORT_ORDERS: Record<Exclude<ShowSort | StreamSort, 'relevance'>, Record<SortOrder, string>> = {
	title: { asc: 'A to Z', desc: 'Z to A' },
	year: { desc: 'newest first', asc: 'oldest first' },
	appearances: { desc: 'most first', asc: 'fewest first' },
	date: { desc: 'newest first', asc: 'oldest first' },
	length: { desc: 'longest first', asc: 'shortest first' }
};

function defaultOrder(sort: ShowSort | StreamSort): SortOrder {
	return sort === 'title' ? 'asc' : 'desc';
}

/** compares what may be unknown, which goes last in either order */
function compareKnown(a: number | null, b: number | null, order: SortOrder): number {
	if (a === null || b === null) {
		return Number(a === null) - Number(b === null);
	}
	return order === 'asc' ? a - b : b - a;
}

interface LibraryInput {
	query: Ref<string>;
	/** selected tag names; OR within a group, AND across groups */
	tags: Ref<string[]>;
	showSort: Ref<ShowSort | null>;
	streamSort: Ref<StreamSort | null>;
	/** null for the sort's usual one */
	order: Ref<SortOrder | null>;
	/** calendar years a stream may be from; only narrows streams, empty for all */
	years: Ref<string[]>;
}

export interface YearCount {
	year: string;
	count: number;
}

interface UseVODLibraryReturn {
	entries: Ref<ProgramEntry[]>;
	entriesBySlug: Ref<Map<string, ProgramEntry>>;
	tagGroups: Ref<TagGroup[]>;
	shows: Ref<ProgramEntry[]>;
	/** AI Search's semantic suggestions, listed after the real matches on the Shows tab */
	relatedShows: Ref<ProgramEntry[]>;
	/** nothing matched the text itself, so the results are AI Search's suggestions */
	closestOnly: Ref<boolean>;
	streams: Ref<StreamEntry[]>;
	/** how many shows each tag would leave, given the query and the other groups' selections */
	showFacets: Ref<Map<number, number>>;
	/** the same, counted in streams */
	streamFacets: Ref<Map<number, number>>;
	/** tags on anything the query matched, whatever tags are selected */
	reachableTags: Ref<Set<number>>;
	/** how many streams each year would leave, newest year first */
	streamYears: Ref<YearCount[]>;
	/** a query, a tag or a year is narrowing the results */
	filtering: Ref<boolean>;
	search: ShallowRef<SettledSearch | null>;
	searching: Ref<boolean>;
	effectiveShowSort: Ref<ShowSort>;
	effectiveStreamSort: Ref<StreamSort>;
	showOrder: Ref<SortOrder>;
	streamOrder: Ref<SortOrder>;
	/** at least one VOD has a length, so sorting by it does something */
	lengthsKnown: Ref<boolean>;
	totalSize: Ref<number>;
	loading: Ref<boolean>;
	errorMessage: Ref<string | null>;
	refresh: () => Promise<void>;
}

const LEADING_PUNCTUATION = /^[^\p{L}\p{N}]+/u;
const ARTICLE = /^(?:the|a|an)\s+/i;
/**
 * Vector score a semantic suggestion needs to be listed beside real matches.
 *
 * Stricter than the server's floor, which only has to clear the bar for "closest" results when
 * nothing else matched: next to real matches, the sparse 'hub' documents that score ~0.6 against
 * any query are just noise, while genuinely related ones measured 0.65 and up.
 */
const RELATED_FLOOR = 0.62;
const TYPE_GROUP = 'Type';

const byTitle = (a: ProgramEntry, b: ProgramEntry): number =>
	a.sortTitle.localeCompare(b.sortTitle, undefined, { numeric: true, sensitivity: 'base' });

/**
 * Everything the /vods page shows, derived on the client from two cached lists.
 *
 * `/vods/list` carries every segment and `/programs/list` every program and tag, so tag facets,
 * sorting and the stream/show cross-reference cost nothing. Only free text goes to AI Search.
 */
export function useVODLibrary({
	query,
	tags: selectedNames,
	showSort,
	streamSort,
	order,
	years
}: LibraryInput): UseVODLibraryReturn {
	const { vods, totalSize, loading: vodsLoading, errorMessage: vodsError, refresh: refreshVODs } = useVODs();
	const {
		programs,
		tags,
		tagGroups,
		loading: catalogLoading,
		errorMessage: catalogError,
		refresh: refreshCatalog
	} = useProgramCatalog();
	const { settled: search, searching } = useProgramSearch(query);

	const tagsById = computed(() => new Map(get(tags).map((tag) => [tag.id, tag])));
	const tagOrder = computed(() => new Map(get(tags).map((tag, index) => [tag.id, index])));

	const entries = computed<ProgramEntry[]>(() => {
		const appearances = new Map<string, ProgramAppearance[]>();
		// /vods/list is newest first, so each list comes out newest first too.
		for (const vod of get(vods)) {
			for (const segment of vod.programs) {
				const list = appearances.get(segment.slug) ?? [];
				const { startS, endS, episode, episodeCode } = segment;
				list.push({ vod, startS, endS, episode, episodeCode });
				appearances.set(segment.slug, list);
			}
		}

		return get(programs).map((program) => {
			const list = appearances.get(program.slug) ?? [];
			const programTags = program.tagIds
				.toSorted((a, b) => (get(tagOrder).get(a) ?? 0) - (get(tagOrder).get(b) ?? 0))
				.flatMap((id) => get(tagsById).get(id) ?? []);
			const kinds = programTags.filter((tag) => tag.group === TYPE_GROUP).map((tag) => tag.name);
			return {
				program,
				kind: kinds.length > 0 ? kinds.join(' · ') : null,
				tags: programTags,
				appearances: list,
				screenTime: list.reduce((sum, appearance) => sum + (appearance.endS - appearance.startS), 0),
				watchable: list.some((appearance) => appearance.vod.available),
				sortTitle: program.title.replace(LEADING_PUNCTUATION, '').replace(ARTICLE, '') || program.title
			};
		});
	});

	const entriesBySlug = computed(() => new Map(get(entries).map((entry) => [entry.program.slug, entry])));

	/**
	 * The settled query's matches, best first, in two tiers.
	 *
	 * `strong` is anything whose text really matches: literal title hits first (someone typing
	 * `chef` expects 'Great Chefs' before anything merely tagged Cooking), then AI Search's keyword
	 * hits over tags and episodes, then local episode and typo-tolerant title matches. `related` is
	 * AI Search's semantic suggestions. Everything but the semantic tier also works when AI Search
	 * is down.
	 */
	const text = computed<{ strong: Map<string, number>; related: Map<string, number> } | null>(() => {
		const settled = get(search);
		if (!settled) {
			return null;
		}
		const { query: needle, keyword, semantic } = settled;
		const titled: ProgramEntry[] = [];
		const keyworded: ProgramEntry[] = [];
		const local: { entry: ProgramEntry; score: number }[] = [];

		for (const entry of get(entries)) {
			const { program } = entry;
			if (matchesText(needle, program.title, ...program.aliases)) {
				titled.push(entry);
			} else if (keyword.has(program.slug)) {
				keyworded.push(entry);
			} else if (matchesText(needle, ...entry.appearances.map((appearance) => appearance.episode))) {
				local.push({ entry, score: 1 });
			} else {
				const score = Math.max(
					...[program.title, ...program.aliases].map((title) => fuzzyScore(needle, title))
				);
				if (score > 0) {
					local.push({ entry, score });
				}
			}
		}

		const position = (entry: ProgramEntry): number => keyword.get(entry.program.slug) ?? Number.POSITIVE_INFINITY;
		const byKeyword = (a: ProgramEntry, b: ProgramEntry): number => position(a) - position(b) || byTitle(a, b);
		const strong = new Map(
			[
				...titled.toSorted(byKeyword),
				...keyworded.toSorted(byKeyword),
				...local.toSorted((a, b) => b.score - a.score || byTitle(a.entry, b.entry)).map(({ entry }) => entry)
			].map((entry, index) => [entry.program.slug, index])
		);
		const related = new Map(
			[...semantic.entries()]
				.filter(
					([slug, score]) =>
						!strong.has(slug) &&
						get(entriesBySlug).has(slug) &&
						(strong.size === 0 || score >= RELATED_FLOOR)
				)
				.toSorted(([, a], [, b]) => b - a)
				.map(([slug], index) => [slug, index])
		);
		return { strong, related };
	});

	/** slug -> position for the main results, or null when there is no query */
	const textRanks = computed(() => {
		const matches = get(text);
		if (!matches) {
			return null;
		}
		return matches.strong.size > 0 ? matches.strong : matches.related;
	});

	const closestOnly = computed(() => {
		const matches = get(text);
		return matches !== null && matches.strong.size === 0 && matches.related.size > 0;
	});

	/** group name -> selected tag ids */
	const selected = computed(() => {
		const names = new Set(get(selectedNames));
		const groups = new Map<string, Set<number>>();
		for (const tag of get(tags)) {
			if (names.has(tag.name)) {
				const ids = groups.get(tag.group) ?? new Set<number>();
				ids.add(tag.id);
				groups.set(tag.group, ids);
			}
		}
		return groups;
	});

	function passesTags(program: Program, ignoreGroup?: string): boolean {
		for (const [group, ids] of get(selected)) {
			if (group !== ignoreGroup && !program.tagIds.some((id) => ids.has(id))) {
				return false;
			}
		}
		return true;
	}

	const textMatched = computed(() => {
		const ranks = get(textRanks);
		return ranks === null ? get(entries) : get(entries).filter((entry) => ranks.has(entry.program.slug));
	});

	const matchedShows = computed(() => get(textMatched).filter((entry) => passesTags(entry.program)));

	const relatedShows = computed(() => {
		const matches = get(text);
		if (!matches || matches.strong.size === 0) {
			return [];
		}
		return [...matches.related.keys()].flatMap((slug) => {
			const entry = get(entriesBySlug).get(slug);
			return entry && passesTags(entry.program) ? [entry] : [];
		});
	});

	const reachableTags = computed(() => new Set(get(textMatched).flatMap((entry) => entry.program.tagIds)));

	const inYears = (vod: VOD): boolean =>
		get(years).length === 0 || get(years).includes(vod.airedOn?.slice(0, 4) ?? '');

	const showFacets = computed(() => {
		const counts = new Map<number, number>();
		for (const entry of get(textMatched)) {
			for (const id of entry.program.tagIds) {
				const tag = get(tagsById).get(id);
				// Standard facet counting: a group's own selection does not narrow its own counts.
				if (tag && passesTags(entry.program, tag.group)) {
					counts.set(id, (counts.get(id) ?? 0) + 1);
				}
			}
		}
		return counts;
	});

	const streamFacets = computed(() => {
		// Sets, because a stream that shows three cartoons still counts once for Animation.
		const found = new Map<number, Set<VOD>>();
		for (const entry of get(textMatched)) {
			for (const id of entry.program.tagIds) {
				const tag = get(tagsById).get(id);
				if (tag && passesTags(entry.program, tag.group)) {
					const list = found.get(id) ?? new Set<VOD>();
					for (const { vod } of entry.appearances) {
						if (inYears(vod)) {
							list.add(vod);
						}
					}
					found.set(id, list);
				}
			}
		}
		return new Map([...found].map(([id, list]) => [id, list.size]));
	});

	/** a query or a tag is narrowing both tabs */
	const narrowing = computed(() => get(textRanks) !== null || get(selected).size > 0);
	const filtering = computed(() => get(narrowing) || get(years).length > 0);

	const effectiveShowSort = computed<ShowSort>(() => {
		const sort = get(showSort);
		if (sort && (sort !== 'relevance' || get(textRanks))) {
			return sort;
		}
		return get(textRanks) ? 'relevance' : 'title';
	});

	const effectiveStreamSort = computed<StreamSort>(() => {
		const sort = get(streamSort);
		if (sort && (sort !== 'relevance' || get(textRanks))) {
			return sort;
		}
		return get(textRanks) ? 'relevance' : 'date';
	});

	const showOrder = computed(() => get(order) ?? defaultOrder(get(effectiveShowSort)));
	const streamOrder = computed(() => get(order) ?? defaultOrder(get(effectiveStreamSort)));

	const shows = computed(() => {
		const ranks = get(textRanks);
		const list = get(matchedShows);
		switch (get(effectiveShowSort)) {
			case 'relevance': {
				return list.toSorted((a, b) => (ranks?.get(a.program.slug) ?? 0) - (ranks?.get(b.program.slug) ?? 0));
			}
			case 'year': {
				return list.toSorted(
					(a, b) => compareKnown(a.program.year, b.program.year, get(showOrder)) || byTitle(a, b)
				);
			}
			case 'appearances': {
				return list.toSorted(
					(a, b) => compareKnown(a.appearances.length, b.appearances.length, get(showOrder)) || byTitle(a, b)
				);
			}
			default: {
				return list.toSorted(get(showOrder) === 'asc' ? byTitle : (a, b): number => byTitle(b, a));
			}
		}
	});

	/** streams the query and tags leave, newest first, before the year filter */
	const matchedStreams = computed<StreamEntry[]>(() => {
		if (!get(narrowing)) {
			return get(vods).map((vod) => ({ vod, matches: [], rank: 0 }));
		}

		const ranks = get(textRanks);
		const showRanks = new Map(
			get(matchedShows).map((entry) => [entry.program.slug, ranks?.get(entry.program.slug) ?? 0])
		);
		const settled = get(search);
		// A stream's own title only counts as a match for plain text searches, not tag filters.
		const titleQuery = settled && get(selected).size === 0 ? settled.query : null;

		const list: StreamEntry[] = [];
		for (const vod of get(vods)) {
			// Best-ranked first, so the card's few inline matches are the ones that earned it a place.
			const matches = vod.programs
				.filter((segment) => showRanks.has(segment.slug))
				.toSorted((a, b) => (showRanks.get(a.slug) ?? 0) - (showRanks.get(b.slug) ?? 0) || a.startS - b.startS);
			const titleMatch = titleQuery !== null && matchesText(titleQuery, vod.title, vod.name);
			if (matches.length === 0 && !titleMatch) {
				continue;
			}
			const best = Math.min(...matches.map((segment) => showRanks.get(segment.slug) ?? 0));
			list.push({ vod, matches, rank: titleMatch ? -1 : best });
		}
		return list;
	});

	const streamYears = computed<YearCount[]>(() => {
		const counts = new Map<string, number>();
		for (const { vod } of get(matchedStreams)) {
			const year = vod.airedOn?.slice(0, 4);
			if (year) {
				counts.set(year, (counts.get(year) ?? 0) + 1);
			}
		}
		return [...counts].map(([year, count]) => ({ year, count })).toSorted((a, b) => b.year.localeCompare(a.year));
	});

	const streams = computed<StreamEntry[]>(() => {
		// VODs that are not uploaded yet only turn up once something is being looked for.
		const list = get(matchedStreams).filter(({ vod }) => (get(filtering) ? inYears(vod) : vod.available));
		switch (get(effectiveStreamSort)) {
			case 'relevance': {
				// stable sort: equal ranks keep the list's newest-first order
				return list.toSorted((a, b) => a.rank - b.rank);
			}
			case 'length': {
				return list.toSorted((a, b) => compareKnown(a.vod.duration, b.vod.duration, get(streamOrder)));
			}
			default: {
				return get(streamOrder) === 'desc' ? list : list.toReversed();
			}
		}
	});

	return {
		entries,
		entriesBySlug,
		tagGroups,
		shows,
		relatedShows,
		closestOnly,
		streams,
		showFacets,
		streamFacets,
		reachableTags,
		streamYears,
		filtering,
		search,
		searching,
		effectiveShowSort,
		effectiveStreamSort,
		showOrder,
		streamOrder,
		lengthsKnown: computed(() => get(vods).some((vod) => vod.duration !== null)),
		totalSize,
		loading: computed(() => get(vodsLoading) || get(catalogLoading)),
		errorMessage: computed(() => get(vodsError) ?? get(catalogError)),
		refresh: async (): Promise<void> => {
			await Promise.all([refreshVODs(), refreshCatalog()]);
		}
	};
}
