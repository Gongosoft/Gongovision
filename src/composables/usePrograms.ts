import { get, watchDebounced } from '@vueuse/core';
import { computed, ref, shallowRef, watch } from 'vue';
import { sharedResource } from '@/composables/sharedResource.ts';
import { MIN_QUERY_LENGTH, normalizeQuery } from '@/utils/search.ts';
import type { Ref, ShallowRef } from 'vue';
import type { Program, ProgramListResponse, ProgramSearchResponse, Tag, TagGroup } from '@/types/program.d.ts';

const catalog = sharedResource<ProgramListResponse>('/programs/list');

const DECADE = /^\d{4}s$/;

/** Warm the catalogue from another route. */
export const prefetchPrograms = catalog.prefetch;

interface UseProgramCatalogReturn {
	programs: Ref<Program[]>;
	tags: Ref<Tag[]>;
	/** the vocabulary by group, most used tag first; decades stay in order */
	tagGroups: Ref<TagGroup[]>;
	loading: Ref<boolean>;
	errorMessage: Ref<string | null>;
	refresh: () => Promise<void>;
}

export function useProgramCatalog(): UseProgramCatalogReturn {
	const { data, error, isFetching, execute } = catalog.use();
	const tags = computed(() => get(data)?.tags ?? []);

	return {
		programs: computed(() => get(data)?.programs ?? []),
		tags,
		tagGroups: computed(() => {
			const groups = new Map<string, TagGroup>();
			for (const tag of get(tags)) {
				const group = groups.get(tag.group) ?? { name: tag.group, tags: [] };
				group.tags.push(tag);
				groups.set(tag.group, group);
			}
			const uses = new Map<number, number>();
			for (const id of (get(data)?.programs ?? []).flatMap((program) => program.tagIds)) {
				uses.set(id, (uses.get(id) ?? 0) + 1);
			}
			for (const group of groups.values()) {
				if (!group.tags.every((tag) => DECADE.test(tag.name))) {
					group.tags.sort((a, b) => (uses.get(b.id) ?? 0) - (uses.get(a.id) ?? 0));
				}
			}
			return [...groups.values()];
		}),
		loading: computed(() => get(isFetching) && !get(data)),
		errorMessage: computed(() => (get(error) ? String(get(error)) : null)),
		refresh: execute
	};
}

/** AI Search's answer, best first. */
export interface SearchRanks {
	/** the text matched (BM25), so these are real results: slug -> position */
	keyword: Map<string, number>;
	/** only the embeddings matched, so these are suggestions: slug -> vector score */
	semantic: Map<string, number>;
}

/** What the current results answer. */
export interface SettledSearch extends SearchRanks {
	query: string;
	/** false when AI Search could not answer and only local matching applies */
	remote: boolean;
}

const NO_RANKS: SearchRanks = { keyword: new Map(), semantic: new Map() };

/** Every query answered this session. Module-level, so Back from a VOD has its results at once. */
const answered = new Map<string, SearchRanks>();

function toRanks({ results }: ProgramSearchResponse): SearchRanks {
	const ranks: SearchRanks = { keyword: new Map(), semantic: new Map() };
	for (const hit of results) {
		if (hit.match === 'keyword') {
			ranks.keyword.set(hit.slug, ranks.keyword.size);
		} else {
			ranks.semantic.set(hit.slug, hit.score);
		}
	}
	return ranks;
}

interface UseProgramSearchReturn {
	/** null while there is no query; otherwise the last query that finished, which may lag the input */
	settled: ShallowRef<SettledSearch | null>;
	/** a newer query is in flight */
	searching: Ref<boolean>;
}

/** How long typing must pause before a (billed) query goes out. */
const DEBOUNCE_MS = 350;

/**
 * Debounced AI Search for the program catalogue.
 *
 * Results are only swapped in once a response lands, so the grid never flashes empty between
 * keystrokes. Each distinct normalised query is fetched at most once per session; the edge cache
 * covers repeats across visitors.
 */
export function useProgramSearch(input: Ref<string>): UseProgramSearchReturn {
	const normalized = computed(() => normalizeQuery(get(input)));
	const settled = shallowRef<SettledSearch | null>(null);
	const searching = ref(false);
	let controller: AbortController | null = null;

	function cancel(): void {
		controller?.abort();
		controller = null;
		searching.value = false;
	}

	/** Settle what needs no request: an empty box, or a query already answered. */
	function settleLocally(query: string): boolean {
		if (query.length < MIN_QUERY_LENGTH) {
			cancel();
			settled.value = null;
			return true;
		}
		const known = answered.get(query);
		if (known) {
			cancel();
			settled.value = { query, ...known, remote: true };
			return true;
		}
		return false;
	}

	async function run(query: string): Promise<void> {
		if (query === get(settled)?.query || settleLocally(query)) {
			return;
		}
		cancel();

		const current = new AbortController();
		controller = current;
		searching.value = true;
		try {
			const response = await fetch(`/programs/search?q=${encodeURIComponent(query)}`, {
				signal: current.signal
			});
			if (!response.ok) {
				throw new Error(`search ${response.status}`);
			}
			const ranks = toRanks(await response.json<ProgramSearchResponse>());
			answered.set(query, ranks);
			settled.value = { query, ...ranks, remote: true };
		} catch (error) {
			if (current.signal.aborted) {
				return;
			}
			console.warn('program search fell back to local matching:', error);
			settled.value = { query, ...NO_RANKS, remote: false };
		} finally {
			if (controller === current) {
				controller = null;
				searching.value = false;
			}
		}
	}

	// Only text that needs a request waits for the debounce.
	watch(normalized, settleLocally);
	watchDebounced(normalized, run, { debounce: DEBOUNCE_MS });
	void run(get(normalized));

	return { settled, searching };
}
