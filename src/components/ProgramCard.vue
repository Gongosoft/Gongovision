<script setup lang="ts">
import UIPanel from '@/components/ui/UIPanel.vue';
import TimestampList from '@/components/TimestampList.vue';
import UIExpandable from '@/components/ui/UIExpandable.vue';
import { computed } from 'vue';
import { RouterLink, useRoute } from 'vue-router';
import { vodPath, vodTitle } from '@/utils/vodLinks.ts';
import { programHue, programImages } from '@/utils/programImages.ts';
import type { ProgramEntry } from '@/composables/useVODLibrary.ts';

const {
	entry,
	view = 'posters',
	aligned = false
} = defineProps<{
	entry: ProgramEntry;
	view?: 'posters' | 'thumbs';
	/** other cards have a list to open, so leave room for one */
	aligned?: boolean;
}>();

const route = useRoute();
const images = computed(() => programImages(entry.program.slug));
/** A backdrop, or failing that the poster, stands in for a missing thumb. */
const art = computed(() => {
	const { poster, thumb, backdrops } = images.value;
	return view === 'thumbs' ? (thumb ?? backdrops[0] ?? poster) : poster;
});
const plays = computed(() =>
	entry.appearances.map(({ vod, startS, episode }) => ({
		key: `${vod.name}-${startS}`,
		to: vodPath(vod, startS),
		seconds: startS,
		title: vodTitle(vod),
		tooltip: [vod.airedOn, vodTitle(vod), episode, vod.available ? null : 'not uploaded yet']
			.filter(Boolean)
			.join(' - ')
	}))
);
const label = computed(() => {
	const { length } = entry.appearances;
	return length === 0 ? null : `${length} ${length === 1 ? 'play' : 'plays'}`;
});
const to = computed(() => ({ query: { ...route.query, show: entry.program.slug } }));
</script>

<template>
	<UIPanel
		as="article"
		interactive
		class="program-card"
		:data-show="entry.program.slug"
		:style="{ '--placeholder-hue': programHue(entry.program.slug) }">
		<RouterLink :to="to" class="card-link">
			<div class="art" :class="view">
				<img
					v-if="art"
					:class="{ whole: view === 'thumbs' && art === images.poster }"
					:src="art"
					alt=""
					loading="lazy" />
				<div v-else class="placeholder">
					<img v-if="images.logo" class="placeholder-logo" :src="images.logo" alt="" loading="lazy" />
				</div>
			</div>
			<div class="caption">
				<span class="title" :title="entry.program.title">{{ entry.program.title }}</span>
				<span class="meta">
					<span>{{ entry.program.yearLabel ?? '—' }}</span>
					<span class="kind" :title="entry.kind ?? undefined">{{ entry.kind }}</span>
				</span>
			</div>
		</RouterLink>
		<UIExpandable v-if="label !== null || aligned" :label="label">
			<TimestampList :rows="plays" />
		</UIExpandable>
	</UIPanel>
</template>

<style scoped>
.card-link {
	color: inherit;
	display: block;
	outline: none;
	text-decoration: none;
}

.art {
	aspect-ratio: 2 / 3;
	background: var(--color-bg);
	overflow: hidden;
	position: relative;

	&.thumbs {
		aspect-ratio: 16 / 9;
	}

	& > img {
		display: block;
		height: 100%;
		object-fit: cover;
		width: 100%;

		&.whole {
			object-fit: contain;
		}
	}
}

/* No artwork: a per-show colour, so neighbouring placeholders are told apart at a glance. */
.placeholder {
	align-items: center;
	background:
		repeating-linear-gradient(135deg, rgb(0 0 0 / 0.16) 0 6px, transparent 6px 12px),
		linear-gradient(oklch(0.34 0.09 var(--placeholder-hue)), oklch(0.18 0.06 calc(var(--placeholder-hue) + 40)));
	box-sizing: border-box;
	display: flex;
	height: 100%;
	justify-content: center;
	padding: 0.75rem;
	text-align: center;
}

.placeholder-logo {
	max-height: 40%;
	max-width: 100%;
	object-fit: contain;
}

.caption {
	border-top: 1px solid var(--color-border);
	container-type: inline-size;
	display: flex;
	flex-direction: column;
	gap: 0.15rem;
	padding: 0.5rem 0.75rem;
}

.title {
	-webkit-box-orient: vertical;
	-webkit-line-clamp: 2;
	display: -webkit-box;
	/* two lines, also when one is enough, so that every card is as tall */
	height: 2.5em;
	line-height: 1.25;
	overflow: hidden;
	overflow-wrap: anywhere;
}

.meta {
	color: var(--color-text-muted);
	display: flex;
	gap: 0.5rem;
	justify-content: space-between;
	white-space: nowrap;
}

.kind {
	overflow: hidden;
	text-overflow: ellipsis;
}

/* three to a row on a phone, where "2020 Music Video" doesn't fit on one line */
@container (max-width: 8.5rem) {
	.meta {
		flex-direction: column;
		gap: 0;
	}

	.kind {
		align-self: flex-end;
		max-width: 100%;
	}
}
</style>
