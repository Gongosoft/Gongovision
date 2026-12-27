<script setup lang="ts">
import UIPanel from '@/components/ui/UIPanel.vue';
import TimestampList from '@/components/TimestampList.vue';
import UIExpandable from '@/components/ui/UIExpandable.vue';
import fallbackThumb from '@/assets/images/thumbnails/fallback.avif';
import { computed } from 'vue';
import { RouterLink } from 'vue-router';
import { vodPath, vodTitle } from '@/utils/vodLinks.ts';
import { formatBytes, formatDuration } from '@/utils/format.ts';
import type { VOD, VODProgram } from '@/types/vod.d.ts';

const {
	vod,
	matches = [],
	aligned = false
} = defineProps<{
	vod: VOD;
	/** the segments that made this card match the current search/filters */
	matches?: VODProgram[];
	/** other cards have a list to open, so leave room for one */
	aligned?: boolean;
}>();

const path = computed(() => vodPath(vod));
const title = computed(() => vodTitle(vod));
/** when, how long and how big, as far as they are known */
const facts = computed(() =>
	[vod.airedOn, vod.duration && formatDuration(vod.duration), vod.available && formatBytes(vod.size)].filter(Boolean)
);

/** in playback order, but what was searched for comes first */
const rows = computed(() => {
	const matched = new Set(matches);
	return [...matches, ...vod.programs.filter((segment) => !matched.has(segment))].map((segment) => {
		const detail = segment.episode === segment.title ? null : segment.episode;
		return {
			key: `${segment.slug}-${segment.startS}`,
			to: vodPath(vod, segment.startS),
			seconds: segment.startS,
			title: segment.title,
			detail,
			tooltip: [segment.title, detail].filter(Boolean).join(' - '),
			faded: matched.size > 0 && !matched.has(segment)
		};
	});
});
const label = computed(() => {
	const { length } = vod.programs;
	if (length === 0) {
		return null;
	}
	const programs = `${length} ${length === 1 ? 'program' : 'programs'}`;
	return matches.length > 0 ? `${matches.length} of ${programs}` : programs;
});
</script>

<template>
	<UIPanel as="article" class="card" :interactive="vod.available" :class="{ unavailable: !vod.available }">
		<component
			:is="path ? RouterLink : 'div'"
			class="card-link"
			v-bind="path ? { to: path } : { 'aria-disabled': 'true' }">
			<div v-if="vod.available" class="thumbnail">
				<img :src="vod.thumbnail ?? fallbackThumb" alt="" loading="lazy" />
			</div>
			<div class="card-info">
				<span class="vod-title" :title="title">{{ title }}</span>
				<span class="facts"><span v-for="fact in facts" :key="String(fact)">{{ fact }}</span></span>
			</div>
		</component>
		<UIExpandable v-if="label !== null || aligned" :label="label" :open="matches.length > 0">
			<TimestampList :rows="rows" />
		</UIExpandable>
	</UIPanel>
</template>

<style scoped>
.unavailable {
	--edge: var(--color-border-light);
}

.card-link {
	color: inherit;
	display: block;
	outline: none;
	text-decoration: none;
}

.thumbnail {
	aspect-ratio: 16 / 9;
	background: var(--color-bg);
	border-bottom: 1px solid var(--color-border);
	position: relative;

	& img {
		display: block;
		height: 100%;
		object-fit: cover;
		width: 100%;
	}
}

.card-info {
	box-sizing: border-box;
	display: flex;
	flex-direction: column;
	gap: 0.4rem;
	padding: 0.6rem 0.75rem;
}

/* one line across the whole card: the first at the left, the last at the right */
.facts {
	color: var(--color-text-muted);
	display: flex;
	gap: 0.75rem;
	justify-content: space-between;
	white-space: nowrap;
}

.vod-title {
	-webkit-box-orient: vertical;
	-webkit-line-clamp: 2;
	display: -webkit-box;
	/* two lines, also when one is enough, so that every card is as tall */
	height: 2.6em;
	line-height: 1.3;
	overflow: hidden;
	overflow-wrap: anywhere;
}
</style>
