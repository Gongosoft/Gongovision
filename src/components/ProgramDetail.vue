<script setup lang="ts">
import UIButton from '@/components/ui/UIButton.vue';
import UIDialog from '@/components/ui/UIDialog.vue';
import ProgramPreview from '@/components/ProgramPreview.vue';
import ProgramEpisodes from '@/components/ProgramEpisodes.vue';
import { RouterLink } from 'vue-router';
import { computed, useTemplateRef, watch } from 'vue';
import { programTrickplay } from '@/utils/trickplay.ts';
import { vodPath, vodTitle } from '@/utils/vodLinks.ts';
import { programImages } from '@/utils/programImages.ts';
import { get, onKeyStroke, useSwipe } from '@vueuse/core';
import { useEpisodes } from '@/composables/useEpisodes.ts';
import { formatDuration, formatTimestamp } from '@/utils/format.ts';
import type { ProgramEntry } from '@/composables/useVODLibrary.ts';

const {
	entry,
	selectedTags,
	open,
	origin = undefined
} = defineProps<{
	entry: ProgramEntry;
	selectedTags: string[];
	open: boolean;
	/** the show's card */
	origin?: () => Element | null | undefined;
}>();
const emit = defineEmits<{ close: []; browseTag: [name: string]; step: [by: -1 | 1] }>();

/** the selected episode's code, empty for the show itself */
const episodeCode = defineModel<string>('episode', { default: '' });

const isSeries = computed(() => entry.tags.some(({ name }) => name === 'Series'));
const {
	episodes,
	loading: episodesLoading,
	failed: episodesFailed,
	retry
} = useEpisodes(computed(() => (get(isSeries) ? entry.program.slug : null)));
const episode = computed(() => get(episodes).find(({ code }) => code === get(episodeCode)) ?? null);
const plays = computed(() => {
	const counts = new Map<string, number>();
	for (const { episodeCode: code } of entry.appearances) {
		if (code) {
			counts.set(code, (counts.get(code) ?? 0) + 1);
		}
	}
	return counts;
});

const images = computed(() => programImages(entry.program.slug));
const backdrops = computed(() => {
	const { thumb, backdrops: own } = images.value;
	return own.length === 0 && thumb ? [thumb] : own;
});
const preview = computed(() => {
	const { slug } = entry.program;
	const own = get(episode)?.trickplay;
	return own ? { path: `${slug}/${own.folder}`, trickplay: own } : { path: slug, trickplay: programTrickplay(slug) };
});
const pictured = computed(() => get(preview).trickplay !== null || backdrops.value.length > 0);
/** of the episode when there is one selected */
const appearances = computed(() =>
	get(episode)
		? entry.appearances.filter((appearance) => appearance.episodeCode === get(episodeCode))
		: entry.appearances
);
const latest = computed(() => {
	const playable = get(appearances).find(({ vod }) => vod.available);
	return playable ? vodPath(playable.vod, playable.startS) : null;
});
const timesShown = computed(() => {
	const { length } = get(appearances);
	return length === 1 ? 'shown once' : `shown ${length} times`;
});
const meta = computed(() => {
	const { yearLabel, runtimeMin } = entry.program;
	const current = get(episode);
	const facts = current
		? [current.code.toUpperCase(), current.airedOn]
		: [yearLabel, entry.kind, runtimeMin ? formatDuration(runtimeMin * 60) : null];
	return facts.filter(Boolean).join(' · ');
});
const screenTime = computed(() => get(appearances).reduce((sum, { startS, endS }) => sum + (endS - startS), 0));

// Episodes are picked from below the picture they change.
const top = useTemplateRef<HTMLElement>('top');
watch(episodeCode, () => get(top)?.scrollIntoView({ block: 'start', behavior: 'smooth' }));
watch(
	() => entry.program.slug,
	() => get(top)?.scrollIntoView({ block: 'start', behavior: 'instant' }),
	{ flush: 'post' }
);

onKeyStroke(['ArrowLeft', 'ArrowRight'], (event) => {
	const modified = event.ctrlKey || event.metaKey || event.altKey || event.shiftKey;
	// these use the arrows themselves
	if (!open || modified || (event.target as Element | null)?.closest('input, select')) {
		return;
	}
	event.preventDefault();
	emit('step', event.key === 'ArrowLeft' ? -1 : 1);
});

const dialog = useTemplateRef<InstanceType<typeof UIDialog>>('dialog');
useSwipe(() => get(dialog)?.$el, {
	onSwipeEnd: ({ target }, direction) => {
		// swiping over the picture looks through the video
		if (!open || (target as Element | null)?.closest('.scrubbable')) {
			return;
		}
		if (direction === 'left' || direction === 'right') {
			emit('step', direction === 'right' ? -1 : 1);
		}
	}
});
</script>

<template>
	<UIDialog
		ref="dialog"
		class="program-detail"
		:open="open"
		:origin="origin"
		:wide="pictured"
		:title="entry.program.title"
		@update:open="emit('close')">
		<div ref="top" class="top" :class="{ plain: !pictured }">
			<ProgramPreview
				v-if="pictured"
				:key="preview.path"
				:path="preview.path"
				:trickplay="preview.trickplay"
				:backdrops="episode?.trickplay ? [] : backdrops" />
			<img v-else-if="images.poster" class="poster" :src="images.poster" alt="" />
			<div class="info">
				<img v-if="images.logo" class="logo" :src="images.logo" alt="" />
				<div v-if="meta || latest" class="line">
					<p v-if="meta" class="meta">{{ meta }}</p>
					<UIButton v-if="latest" variant="primary" :to="latest">play latest</UIButton>
				</div>
				<template v-if="episode">
					<h3>{{ episode.title ?? `Episode ${episode.number}` }}</h3>
					<div class="overview">
						<p>{{ episode.overview ?? 'no description.' }}</p>
					</div>
					<UIButton class="back" variant="plain" @click="episodeCode = ''">&lt; about the show</UIButton>
				</template>
				<ul v-if="!episode && entry.tags.length > 0" class="tags" aria-label="Tags">
					<li v-for="tag in entry.tags" :key="tag.id">
						<UIButton
							:active="selectedTags.includes(tag.name)"
							:title="`Browse ${tag.group}: ${tag.name}`"
							@click="emit('browseTag', tag.name)">
							{{ tag.name }}
						</UIButton>
					</li>
				</ul>
				<div v-if="!episode && (entry.program.overview || entry.program.aliases.length > 0)" class="overview">
					<p v-if="entry.program.overview">{{ entry.program.overview }}</p>
					<p v-if="entry.program.aliases.length > 0" class="aliases">
						also known as {{ entry.program.aliases.join(', ') }}
					</p>
				</div>
			</div>
		</div>

		<section v-if="appearances.length > 0" class="appearances" aria-label="Shown on">
			<p class="summary">
				{{ timesShown }}, {{ formatDuration(screenTime) }} in total{{ latest ? '' : ', not uploaded yet' }}
			</p>
			<ul>
				<li
					v-for="{ vod, startS, endS, episode: shownEpisode, episodeCode: code } in appearances"
					:key="`${vod.name}-${startS}`">
					<component
						:is="vod.available ? RouterLink : 'div'"
						class="appearance hue"
						v-bind="vod.available ? { to: vodPath(vod, startS) } : {}">
						<span class="date">{{ vod.airedOn ?? '—' }}</span>
						<span class="title">
							{{ vodTitle(vod) }}
							<span v-if="shownEpisode && !episode" class="episode">
								{{ code?.toUpperCase() }} {{ shownEpisode }}
							</span>
						</span>
						<span class="when"
							>at {{ formatTimestamp(startS) }} for {{ formatDuration(endS - startS) }}</span
						>
					</component>
				</li>
			</ul>
		</section>

		<ProgramEpisodes v-if="episodes.length > 0" v-model="episodeCode" :episodes="episodes" :plays="plays" />
		<p v-else-if="episodesLoading" class="summary">loading episodes...</p>
		<p v-else-if="episodesFailed" class="summary">
			couldn't load the episodes. <UIButton @click="retry">retry</UIButton>
		</p>
	</UIDialog>
</template>

<style scoped>
/* swiping sideways changes the show, instead of going back in history */
.program-detail,
.program-detail :deep(*) {
	touch-action: pan-y pinch-zoom;
}

/* the picture gets most of the window: the wider it is, the finer it scrubs */
.top {
	align-items: start;
	display: grid;
	grid-template-columns: minmax(0, 5fr) minmax(0, 3fr);

	&.plain {
		grid-template-columns: auto minmax(0, 1fr);
	}

	@media (max-width: 800px) {
		&,
		&.plain {
			grid-template-columns: minmax(0, 1fr);
		}
	}
}

.poster {
	aspect-ratio: 2 / 3;
	display: block;
	object-fit: cover;
	width: min(16rem, 100%);

	@media (max-width: 800px) {
		margin: 1rem 1rem 0;
		width: 10rem;
	}
}

/* the picture decides how tall this is, and a long description scrolls in what is left */
.info {
	box-sizing: border-box;
	display: flex;
	flex-direction: column;
	gap: 0.75rem;
	min-width: 0;
	padding: 1rem;

	@media (min-width: 801px) {
		:is(.preview, .poster) + & {
			height: 0;
			min-height: 100%;
			overflow-y: auto;
			scrollbar-color: var(--color-border-light) transparent;
		}
	}

	& > * {
		flex-shrink: 0;
	}

	& p {
		margin: 0;
	}
}

.logo {
	align-self: center;
	filter: drop-shadow(0 0 1px rgb(255 255 255 / 0.5));
	max-height: 9rem;
	object-fit: contain;
	width: min(24rem, 100%);
}

.meta {
	color: var(--color-accent);
}

.line {
	align-items: center;
	display: flex;
	flex-wrap: wrap;
	gap: 0.5rem 1rem;
	justify-content: space-between;
}

h3 {
	font: inherit;
	margin: 0;
	overflow-wrap: anywhere;
}

.back {
	align-self: flex-start;
	padding-inline: 0;
}

.tags {
	display: flex;
	flex-wrap: wrap;
	gap: 0.4rem;
	list-style: none;
	margin: 0;
	padding: 0;
}

.overview {
	overflow-y: auto;
	overscroll-behavior: contain;
	scrollbar-color: var(--color-border-light) transparent;
	scrollbar-gutter: stable;
	max-height: 14rem;

	@media (min-width: 801px) {
		:is(.preview, .poster) + .info > & {
			flex: 0 1 auto;
			max-height: none;
			min-height: 6rem;
		}
	}

	line-height: 1.5;
	overflow-wrap: anywhere;
	/* keeps the paragraphs */
	& p {
		white-space: pre-line;
	}

	& .aliases:not(:first-child) {
		margin-top: 0.75rem;
	}
}

.aliases,
.summary,
.when,
.date,
.episode {
	color: var(--color-text-muted);
}

.appearances {
	border-top: 1px solid var(--color-border);

	& ul {
		list-style: none;
		margin: 0;
		padding: 0;
	}
}

.appearance {
	border-top: 1px dashed var(--color-border);
	color: inherit;
	display: grid;
	gap: 0 1rem;
	grid-template-columns: 6rem 1fr auto;
	padding: 0.5rem 1rem;
	text-decoration: none;

	&:is(div) {
		opacity: 0.65;
	}

	&:is(a) .title {
		color: var(--lit);
	}

	&:is(a):hover {
		background: color-mix(in srgb, var(--lit) 18%, transparent);
	}

	&:focus-visible {
		outline: 2px solid var(--color-accent);
		outline-offset: -2px;
	}

	@media (max-width: 560px) {
		& .when {
			grid-column: 2;
		}
	}
}

.summary {
	margin: 0;
	padding: 0.6rem 1rem;
}

.title {
	overflow-wrap: anywhere;
}

.episode {
	display: block;
}
</style>
