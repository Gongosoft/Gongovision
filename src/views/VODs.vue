<script setup lang="ts">
import VODCard from '@/components/VODCard.vue';
import UITabs from '@/components/ui/UITabs.vue';
import UICross from '@/components/ui/UICross.vue';
import UIInput from '@/components/ui/UIInput.vue';
import UIPanel from '@/components/ui/UIPanel.vue';
import UIButton from '@/components/ui/UIButton.vue';
import UISelect from '@/components/ui/UISelect.vue';
import UIStatus from '@/components/ui/UIStatus.vue';
import VODFilters from '@/components/VODFilters.vue';
import postersSVG from '@/assets/images/grid.svg?raw';
import UIColumns from '@/components/ui/UIColumns.vue';
import UIHeading from '@/components/ui/UIHeading.vue';
import filterSVG from '@/assets/images/filter.svg?raw';
import searchSVG from '@/assets/images/search.svg?raw';
import ProgramCard from '@/components/ProgramCard.vue';
import backSVG from '@/assets/images/arrow-left.svg?raw';
import shuffleSVG from '@/assets/images/shuffle.svg?raw';
import ProgramDetail from '@/components/ProgramDetail.vue';
import clipsSVG from '@/assets/images/book-heart-solid.svg?raw';
import thumbsSVG from '@/assets/images/gallery-thumbnails.svg?raw';
import { useHead } from '@unhead/vue';
import { useRouteQuery } from '@vueuse/router';
import { formatBytes } from '@/utils/format.ts';
import { useRoute, useRouter } from 'vue-router';
import { prefetchClips } from '@/composables/useClips.ts';
import { useScrollMemory } from '@/composables/useScrollMemory.ts';
import { get, onKeyStroke, useElementSize, useLocalStorage, useMediaQuery } from '@vueuse/core';
import { computed, nextTick, onMounted, shallowRef, useTemplateRef, watch, watchEffect } from 'vue';
import { SHOW_SORTS, SORT_ORDERS, STREAM_SORTS, useVODLibrary } from '@/composables/useVODLibrary.ts';
import type { ProgramEntry, ShowSort, StreamEntry, StreamSort } from '@/composables/useVODLibrary.ts';

const route = useRoute();
const router = useRouter();

// Everything that shapes the results lives in the URL, so a search can be shared and Back works.
const tab = useRouteQuery<string | undefined, 'streams' | 'shows'>('tab', undefined, {
	transform: {
		get: (value) => (value === 'shows' ? 'shows' : 'streams'),
		set: (value) => (value === 'shows' ? value : undefined)
	}
});
const query = useRouteQuery<string>('q', '');
function asList(value: string | string[] | undefined): string[] {
	if (Array.isArray(value)) {
		return value;
	}
	return value ? [value] : [];
}

const selectedTags = useRouteQuery<string | string[] | undefined, string[]>('tag', undefined, {
	transform: {
		get: asList,
		set: (value) => (value.length > 0 ? value : undefined)
	}
});
const selectedYears = useRouteQuery<string | string[] | undefined, string[]>('year', undefined, {
	transform: {
		get: asList,
		set: (value) => (value.length > 0 ? value : undefined)
	}
});
const sort = useRouteQuery<string>('sort', '');
const order = useRouteQuery<string>('order', '');
const showSlug = useRouteQuery<string>('show', '');
const episode = useRouteQuery<string>('episode', '');

const {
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
	lengthsKnown,
	totalSize,
	loading,
	errorMessage,
	refresh
} = useVODLibrary({
	query,
	tags: selectedTags,
	years: selectedYears,
	showSort: computed(() =>
		get(tab) === 'shows' && Object.hasOwn(SHOW_SORTS, get(sort)) ? (get(sort) as ShowSort) : null
	),
	streamSort: computed(() =>
		get(tab) === 'streams' && Object.hasOwn(STREAM_SORTS, get(sort)) ? (get(sort) as StreamSort) : null
	),
	order: computed(() => {
		const value = get(order);
		return value === 'asc' || value === 'desc' ? value : null;
	})
});

const openEntry = computed(() => (get(showSlug) ? (get(entriesBySlug).get(get(showSlug)) ?? null) : null));
/** the one to draw, which is still there while its window closes */
const drawnEntry = shallowRef<ProgramEntry | null>(null);
watchEffect(() => {
	drawnEntry.value = get(openEntry) ?? drawnEntry.value;
});

// Kept across visits: a filter panel that forgets it was open is annoying to re-open.
const filtersOpen = useLocalStorage('vods:filters-open', false);
const SHOWS_VIEWS = [
	{ value: 'posters', title: 'Posters', icon: postersSVG },
	{ value: 'thumbs', title: 'Thumbs', icon: thumbsSVG }
] as const;
const showsView = useLocalStorage<'posters' | 'thumbs'>('vods:shows-view', 'posters');

function selectTab(next: 'streams' | 'shows'): void {
	if (get(tab) === next) {
		return;
	}
	// Sorts and stream years are per tab, so switching starts from the default.
	sort.value = '';
	order.value = '';
	selectedYears.value = [];
	tab.value = next;
}

function toggleTag(name: string): void {
	const current = get(selectedTags);
	selectedTags.value = current.includes(name) ? current.filter((tag) => tag !== name) : [...current, name];
}

function toggleYear(year: string): void {
	const current = get(selectedYears);
	selectedYears.value = current.includes(year) ? current.filter((other) => other !== year) : [...current, year];
}

function clearFilters(): void {
	query.value = '';
	selectedTags.value = [];
	selectedYears.value = [];
	sort.value = '';
	order.value = '';
}

const activeFilters = computed(() => [
	...get(selectedYears).map((name) => ({ name, remove: (): void => toggleYear(name) })),
	...get(selectedTags).map((name) => ({ name, remove: (): void => toggleTag(name) }))
]);

/** Close the show panel: step back when it was opened from this page, otherwise drop the param. */
function closeShow(): void {
	const back: unknown = window.history.state?.back;
	if (typeof back === 'string') {
		const previous = router.resolve(back);
		if (previous.path === route.path && !previous.query.show) {
			router.back();
			return;
		}
	}
	showSlug.value = '';
	episode.value = '';
}

/** A tag in the show panel browses every show that has it. */
function browseTag(name: string): void {
	const current = get(selectedTags);
	void router.replace({
		query: {
			...route.query,
			show: undefined,
			episode: undefined,
			sort: undefined,
			order: undefined,
			year: undefined,
			tab: 'shows',
			tag: current.includes(name) ? current : [...current, name]
		}
	});
}

/** Whether it is known what was shown on which stream; without that, streams have no tags to filter by. */
const linked = computed(() => get(entries).some((entry) => entry.appearances.length > 0));

/** the sorts that do something: how well things match needs a search, and the others need to be known */
const sortOptions = computed(() => {
	const useless = new Set([
		...(get(search) ? [] : ['relevance']),
		...(get(lengthsKnown) ? [] : ['length']),
		...(get(linked) ? [] : ['appearances'])
	]);
	const all = Object.entries(get(tab) === 'streams' ? STREAM_SORTS : SHOW_SORTS);
	return Object.fromEntries(all.filter(([value]) => !useless.has(value)));
});
/** the button that turns the order around; relevance only goes one way */
const direction = computed(() => {
	const by = get(tab) === 'shows' ? get(effectiveShowSort) : get(effectiveStreamSort);
	const current = get(tab) === 'shows' ? get(showOrder) : get(streamOrder);
	const other = current === 'asc' ? 'desc' : 'asc';
	return {
		current,
		other,
		label:
			by === 'relevance'
				? 'Best match first'
				: `Sorted ${SORT_ORDERS[by][current]}, change to ${SORT_ORDERS[by][other]}`,
		disabled: by === 'relevance'
	} as const;
});

const currentSort = computed<string>({
	get: () => (get(tab) === 'shows' ? get(effectiveShowSort) : get(effectiveStreamSort)),
	set: (value) => {
		// Sorts have different usual directions, but picking another one keeps the current.
		if (!get(direction).disabled) {
			order.value = get(direction).current;
		}
		sort.value = value;
	}
});

const listed = computed(() => !get(loading) && !get(errorMessage));
const tabs = computed(() => [
	{ value: 'streams' as const, label: 'streams', count: get(listed) ? get(streams).length : undefined },
	{ value: 'shows' as const, label: 'shows', count: get(listed) ? get(shows).length : undefined }
]);

const playable = computed(() => get(streams).filter(({ vod }) => vod.available));
const isPhone = useMediaQuery('(max-width: 480px)');
const showWidth = computed(() => {
	if (get(showsView) === 'thumbs') {
		return get(isPhone) ? 10 : 16;
	}
	return get(isPhone) ? 7 : 9.5;
});
const showKey = ({ program }: ProgramEntry): string => program.slug;
// Cards without a list to open leave room for one, but only where others do have one.
const alignStreams = computed(() => get(streams).some(({ vod }) => vod.programs.length > 0));
const alignShows = computed(() => [...get(shows), ...get(relatedShows)].some((entry) => entry.appearances.length > 0));
const vodName = ({ vod }: StreamEntry): string => vod.name;
const pending = computed(() => get(streams).filter(({ vod }) => !vod.available));

/** A random playable VOD from whatever is currently listed, or from everything. */
function shuffle(): void {
	const pool = get(playable);
	const pick = pool[Math.floor(Math.random() * pool.length)];
	if (pick) {
		void router.push(`/vods/${encodeURIComponent(pick.vod.name)}`);
	}
}

const plural = (count: number, noun: string): string => `${count} ${noun}${count === 1 ? '' : 's'}`;

const summary = computed(() => {
	if (get(tab) === 'shows') {
		return plural(get(shows).length, 'show');
	}
	if (get(pending).length > 0 && get(playable).length === 0) {
		return `${plural(get(pending).length, 'stream')}, none uploaded yet`;
	}
	return get(pending).length > 0
		? `${plural(get(playable).length, 'stream')} to watch, ${get(pending).length} not uploaded yet`
		: plural(get(streams).length, 'stream');
});

/** What the results answer, and how far to trust them. */
const searchNote = computed(() => {
	const settled = get(search);
	if (!settled) {
		return '';
	}
	let note = ` for “${settled.query}”`;
	if (get(closestOnly) && get(shows).length > 0) {
		note += ' (nothing matched directly, these are the closest)';
	}
	return settled.remote ? note : `${note} (smart search unavailable, matching titles only)`;
});

// The bar is fixed, so the scroll area is pushed below its measured height rather than a guessed
// padding that breaks as soon as it wraps onto two rows.
const bar = useTemplateRef<InstanceType<typeof UIPanel>>('bar');
const input = useTemplateRef<InstanceType<typeof UIInput>>('input');
const { height: barHeight } = useElementSize(bar, { width: 0, height: 0 }, { box: 'border-box' });
const contentStyle = computed(() =>
	get(barHeight) > 0 ? { '--bar-height': `${Math.round(get(barHeight))}px` } : undefined
);

const scroller = useTemplateRef<HTMLElement>('scroller');
useScrollMemory(
	scroller,
	computed(() => !get(loading) && !get(searching))
);

// New results start at the top, not wherever the previous ones were scrolled to.
watch(
	() =>
		[
			get(tab),
			get(sort),
			get(order),
			get(selectedTags).join('\n'),
			get(selectedYears).join('\n'),
			get(search)?.query
		].join('\t'),
	() => get(scroller)?.scrollTo({ top: 0, behavior: 'instant' })
);

function openCard(): Element | null | undefined {
	return get(scroller)?.querySelector(`[data-show="${get(drawnEntry)?.program.slug}"] a`);
}

/** opens the next or previous show in the grid */
async function stepShow(by: -1 | 1): Promise<void> {
	const listedShows = [...get(shows), ...get(relatedShows)];
	const index = listedShows.findIndex(({ program }) => program.slug === get(showSlug));
	const next = index === -1 || get(tab) !== 'shows' ? undefined : listedShows[index + by];
	if (!next) {
		return;
	}
	showSlug.value = next.program.slug;
	episode.value = '';
	await nextTick();
	openCard()?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
}

/** The panel sits above the results, so opening it from further down has to go back up to it. */
function toggleFilters(): void {
	filtersOpen.value = !get(filtersOpen);
	if (get(filtersOpen)) {
		get(scroller)?.scrollTo({ top: 0, behavior: 'instant' });
	}
}

// `/` focuses the search box, as on most media sites.
onKeyStroke('/', (event) => {
	const target = event.target as HTMLElement | null;
	if (get(openEntry) || target?.closest('input, textarea, select, [contenteditable]')) {
		return;
	}
	event.preventDefault();
	get(input)?.focus();
});

// /clips is one click away and its list never changes within a session, so warm it here.
onMounted(prefetchClips);

useHead({
	title: computed(() => get(openEntry)?.program.title ?? (formatBytes(get(totalSize)) || 'VODs'))
});
</script>

<template>
	<UIPanel id="vod-bar" ref="bar" as="div">
		<div class="controls">
			<UIButton class="icon-button" to="/" title="Back" aria-label="Back">
				<span class="bar-icon" aria-hidden="true" v-html="backSVG" />
			</UIButton>
			<UITabs :model-value="tab" :tabs="tabs" controls="vods" @update:model-value="selectTab" />
			<UIInput
				ref="input"
				v-model="query"
				class="search"
				type="search"
				label="Search streams and shows"
				placeholder="search streams and shows..."
				autocomplete="off"
				spellcheck="false"
				enterkeyhint="search">
				<template #before><span class="bar-icon" aria-hidden="true" v-html="searchSVG" /></template>
				<template #after>
					<span v-if="searching" class="spinner" aria-hidden="true" />
					<button
						v-if="query"
						type="button"
						class="clear-input"
						aria-label="Clear search"
						@click="query = ''">
						<UICross />
					</button>
				</template>
			</UIInput>
			<UIButton
				class="icon-button filter-button"
				:aria-expanded="filtersOpen"
				aria-controls="vod-filters"
				title="Filters"
				:aria-label="activeFilters.length > 0 ? `Filters, ${activeFilters.length} active` : 'Filters'"
				@click="toggleFilters">
				<span class="bar-icon" aria-hidden="true" v-html="filterSVG" />
				<span v-if="activeFilters.length > 0" class="badge">{{ activeFilters.length }}</span>
			</UIButton>
			<UIButton
				class="icon-button shuffle-button"
				title="Play a random stream"
				aria-label="Play a random stream"
				:disabled="playable.length === 0"
				@click="shuffle">
				<span class="bar-icon" aria-hidden="true" v-html="shuffleSVG" />
			</UIButton>
			<UIButton class="icon-button" to="/clips" title="Clips" aria-label="Clips">
				<span class="bar-icon" aria-hidden="true" v-html="clipsSVG" />
			</UIButton>
		</div>
		<div v-if="listed" class="results-bar">
			<p role="status">{{ summary }}{{ searchNote }}</p>
			<UIButton
				v-for="filter in activeFilters"
				:key="filter.name"
				active
				:aria-label="`Remove filter ${filter.name}`"
				@click="filter.remove">
				{{ filter.name }} <UICross class="remove" />
			</UIButton>
			<UIButton v-if="filtering || activeFilters.length > 0" variant="plain" @click="clearFilters">
				clear all
			</UIButton>
			<div class="arrange">
				<div v-if="tab === 'shows'" class="view-switch" role="group" aria-label="View">
					<UIButton
						v-for="{ value, title, icon } in SHOWS_VIEWS"
						:key="value"
						:active="showsView === value"
						:title="title"
						:aria-label="title"
						@click="showsView = value">
						<span class="bar-icon" aria-hidden="true" v-html="icon" />
					</UIButton>
				</div>
				<UISelect v-model="currentSort" label="Sort by" :options="sortOptions" />
				<UIButton
					class="order"
					:class="direction.current"
					:title="direction.label"
					:aria-label="direction.label"
					:disabled="direction.disabled"
					@click="order = direction.other">
					<span class="bar-icon" aria-hidden="true" v-html="backSVG" />
				</UIButton>
			</div>
		</div>
	</UIPanel>

	<div id="vods" ref="scroller" :style="contentStyle">
		<VODFilters
			v-if="filtersOpen && listed"
			id="vod-filters"
			:tag-groups="tab === 'shows' || linked ? tagGroups : []"
			:facet-counts="tab === 'shows' ? showFacets : streamFacets"
			:reachable-tags="reachableTags"
			:selected-tags="selectedTags"
			:years="tab === 'streams' ? streamYears : []"
			:selected-years="selectedYears"
			@toggle-tag="toggleTag"
			@toggle-year="toggleYear" />

		<UIStatus v-if="loading" message="loading..." />
		<UIStatus v-else-if="errorMessage" error :message="errorMessage">
			<UIButton @click="refresh()">retry</UIButton>
		</UIStatus>
		<div v-else-if="tab === 'streams'" :class="{ stale: searching }">
			<UIColumns
				v-if="playable.length > 0"
				v-slot="{ item }"
				:items="playable"
				:item-key="vodName"
				:min-width="16">
				<VODCard :vod="item.vod" :matches="item.matches" :aligned="alignStreams" />
			</UIColumns>
			<template v-if="pending.length > 0">
				<UIPanel as="div" class="section-heading"><UIHeading>not uploaded yet</UIHeading></UIPanel>
				<UIColumns v-slot="{ item }" :items="pending" :item-key="vodName" :min-width="16">
					<VODCard :vod="item.vod" :matches="item.matches" :aligned="alignStreams" />
				</UIColumns>
			</template>
			<UIStatus v-if="streams.length === 0" message="no streams match.">
				<UIButton v-if="shows.length > 0" @click="selectTab('shows')">
					see {{ plural(shows.length, 'show') }}
				</UIButton>
			</UIStatus>
		</div>
		<div v-else :class="{ stale: searching }">
			<UIColumns
				v-if="shows.length > 0"
				v-slot="{ item }"
				:items="shows"
				:item-key="showKey"
				:min-width="showWidth">
				<ProgramCard :entry="item" :view="showsView" :aligned="alignShows" />
			</UIColumns>
			<UIStatus v-else message="no shows match.">
				<UIButton v-if="streams.length > 0" @click="selectTab('streams')">
					see {{ plural(streams.length, 'stream') }}
				</UIButton>
			</UIStatus>
			<template v-if="relatedShows.length > 0">
				<UIPanel as="div" class="section-heading"><UIHeading>related</UIHeading></UIPanel>
				<UIColumns v-slot="{ item }" :items="relatedShows" :item-key="showKey" :min-width="showWidth">
					<ProgramCard :entry="item" :view="showsView" :aligned="alignShows" />
				</UIColumns>
			</template>
		</div>
	</div>

	<ProgramDetail
		v-if="drawnEntry"
		v-model:episode="episode"
		:open="openEntry !== null"
		:entry="drawnEntry"
		:origin="openCard"
		:selected-tags="selectedTags"
		@close="closeShow"
		@step="stepShow"
		@browse-tag="browseTag" />
</template>

<style scoped>
/* below the faces in the top corners, or between them when there is room */
#vod-bar,
#vods {
	--bar-top: 0.75rem;

	@media (max-width: 1440px) {
		--bar-top: 4.5rem;
	}

	@media (max-width: 480px) {
		--bar-top: 3.25rem;
	}
}

#vod-bar {
	left: 50%;
	position: fixed;
	top: var(--bar-top);
	transform: translateX(-50%);
	width: min(72rem, calc(100vw - 2rem));
	z-index: 3;

	@media (max-width: 480px) {
		width: calc(100vw - 1rem);
	}
}

.controls,
.results-bar {
	display: flex;
	flex-wrap: wrap;
	gap: 0.5rem;
	/* clears the cut corners */
	padding: 0.6rem 0.9rem;
}

.search {
	flex: 1;

	/* its own row below the tabs, so there is room to read what was typed */
	@media (max-width: 640px) {
		flex-basis: 60%;
		order: 1;
	}
}

.bar-icon {
	/* of the button or box it is in */
	color: var(--lit);
	display: flex;

	& :deep(svg) {
		display: block;
		fill: currentColor;
		height: 20px;
		width: 20px;
	}
}

/* a blinking block, like a terminal's cursor */
.spinner {
	animation: blink 0.6s steps(2, jump-none) infinite;
	background: var(--color-active);
	height: 1em;
	width: 0.6em;
}

@keyframes blink {
	to {
		opacity: 0;
	}
}

.clear-input {
	all: unset;
	cursor: pointer;
	padding: 0 0.3rem;

	&:hover,
	&:focus-visible {
		color: var(--color-active);
	}
}

.icon-button {
	padding: 0.35rem 0.6rem;
}

.shuffle-button {
	@media (max-width: 640px) {
		margin-left: auto;
	}
}

.filter-button {
	/* beside the search box, which has its own row here */
	@media (max-width: 640px) {
		order: 2;
	}

	&[aria-expanded='true'] {
		background: color-mix(in srgb, var(--lit) 18%, var(--color-surface));
	}
}

.view-switch {
	display: flex;

	& > * {
		padding: 0.25rem 0.5rem;

		&:not(:first-child) {
			margin-left: -1px;
		}
	}

	& [aria-pressed='true'] .bar-icon {
		color: inherit;
	}
}

.badge {
	background: var(--color-active);
	color: var(--color-bg);
	line-height: 1.2;
	padding: 0 0.35em;
}

.results-bar {
	align-items: center;
	border-top: 1px dashed var(--color-border);
	color: var(--color-text-muted);

	& p {
		margin: 0;
	}

	& .arrange {
		display: flex;
		gap: 0.5rem;
		margin-left: auto;

		/* as wide as its longest option otherwise, which wraps the row */
		@media (max-width: 480px) {
			& :deep(select) {
				width: 7rem;
			}
		}
	}

	& .order {
		padding: 0 0.3rem;

		/* the arrow points left */
		& .bar-icon {
			rotate: -90deg;
		}

		&.asc .bar-icon {
			rotate: 90deg;
		}
	}

	& .remove {
		height: 7px;
		width: 7px;
	}
}

#vods {
	inset: 0;
	overflow-y: auto;
	padding: calc(var(--bar-top) + var(--bar-height, 6.75rem) + 1rem) 1rem 6rem;
	position: fixed;
	scrollbar-color: var(--color-border-light) transparent;

	@media (max-width: 480px) {
		padding-inline: 0.5rem;
	}

	& > * {
		margin-inline: auto;
		max-width: 72rem;
	}
}

/* Darkened, not faded: see-through cards are unreadable over the background. */
.stale {
	filter: brightness(0.6);
	transition: filter 150ms ease;
}

.section-heading {
	--cut: 8px;
	margin: 2rem 0 1rem;
	padding: 0.6rem 1rem;
}
</style>
