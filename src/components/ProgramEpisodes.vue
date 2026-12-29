<script setup lang="ts">
import UISelect from '@/components/ui/UISelect.vue';
import { get } from '@vueuse/core';
import { computed, ref, watch } from 'vue';
import type { Episode } from '@/types/program.d.ts';

const { episodes, plays } = defineProps<{
	episodes: Episode[];
	/** episode code -> how many times it was shown */
	plays: Map<string, number>;
}>();

/** the selected episode's code */
const selected = defineModel<string>({ required: true });

const seasonName = (season: number): string => (season === 0 ? 'Specials' : `Season ${season}`);
const seasonKey = (season: number): string => `s${season}`;

/** specials last */
const seasons = computed(() => {
	const numbers = [...new Set(episodes.map((episode) => episode.season))];
	return numbers.toSorted((a, b) => (a || Number.POSITIVE_INFINITY) - (b || Number.POSITIVE_INFINITY));
});
const options = computed(() =>
	Object.fromEntries(get(seasons).map((season) => [seasonKey(season), seasonName(season)]))
);

const current = ref('');
watch(
	[selected, seasons],
	() => {
		const episode = episodes.find(({ code }) => code === get(selected));
		if (episode) {
			current.value = seasonKey(episode.season);
		} else if (!Object.hasOwn(get(options), get(current))) {
			current.value = seasonKey(get(seasons)[0] ?? 1);
		}
	},
	{ immediate: true }
);

const listed = computed(() => episodes.filter(({ season }) => seasonKey(season) === get(current)));
const meta = (episode: Episode): string =>
	[episode.airedOn, plays.has(episode.code) ? `shown ×${plays.get(episode.code)}` : null].filter(Boolean).join(' · ');
</script>

<template>
	<section class="episodes" aria-label="Episodes">
		<header>
			<p>{{ episodes.length }} {{ episodes.length === 1 ? 'episode' : 'episodes' }}</p>
			<UISelect v-if="seasons.length > 1" v-model="current" label="Season" :options="options" />
		</header>
		<ol>
			<li v-for="episode in listed" :key="episode.code">
				<button
					type="button"
					class="hue"
					:aria-pressed="episode.code === selected"
					:class="{ previewable: episode.trickplay }"
					@click="selected = episode.code === selected ? '' : episode.code">
					<span class="number">{{ episode.number }}</span>
					<span class="title">{{ episode.title ?? `Episode ${episode.number}` }}</span>
					<span class="meta">{{ meta(episode) }}</span>
				</button>
			</li>
		</ol>
	</section>
</template>

<style scoped>
.episodes {
	border-top: 1px solid var(--color-border);
}

header {
	align-items: center;
	display: flex;
	gap: 1rem;
	justify-content: space-between;
	min-height: 2rem;
	padding: 0.5rem 1rem;

	& p {
		color: var(--color-text-muted);
		margin: 0;
	}
}

ol {
	list-style: none;
	margin: 0;
	padding: 0;
}

button {
	all: unset;
	border-top: 1px dashed var(--color-border);
	box-sizing: border-box;
	color: var(--color-text-muted);
	cursor: pointer;
	display: grid;
	gap: 0 1rem;
	grid-template-columns: 2.5rem 1fr auto;
	padding: 0.5rem 1rem;
	width: 100%;

	/* there is a video to look through */
	&.previewable:not([aria-pressed='true']) .title {
		color: var(--color-text);
	}

	&:hover {
		background: color-mix(in srgb, var(--lit) 18%, transparent);
	}

	&:focus-visible {
		outline: 2px solid var(--color-accent);
		outline-offset: -2px;
	}

	&[aria-pressed='true'] {
		background: var(--lit-active);

		& > * {
			color: var(--color-bg);
		}
	}

	@media (max-width: 560px) {
		& .meta {
			grid-column: 2;
		}
	}
}

.number {
	color: var(--color-accent);
}

.title {
	overflow-wrap: anywhere;
}
</style>
