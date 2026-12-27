<script setup lang="ts">
import UIDialog from '@/components/ui/UIDialog.vue';
import { formatTimeAgo, get, useIntervalFn, useNow } from '@vueuse/core';
import type { ApiNowPlayingSongHistory, ApiSong } from '@/types/azuracast.d.ts';

defineProps<{ history: ApiNowPlayingSongHistory[] }>();

const open = defineModel<boolean>('open', { default: false });

function byline({ artist, album }: ApiSong): string {
	return [artist, album].filter(Boolean).join(' - ');
}

const now = useNow({ scheduler: (update) => useIntervalFn(update, 30_000) });

function timeAgo(unixSeconds: number): string {
	return formatTimeAgo(new Date(unixSeconds * 1000), {}, get(now));
}
</script>

<template>
	<UIDialog v-model:open="open" title="Song History">
		<p v-if="!history.length">no records to display.</p>
		<ol v-else>
			<li v-for="row in history" :key="row.sh_id">
				<img v-if="row.song.art" :src="row.song.art" alt="" loading="lazy" />
				<div class="song">
					<span>{{ row.song.title ?? row.song.text }}</span>
					<span class="byline">{{ byline(row.song) }}</span>
				</div>
				<small>{{ timeAgo(row.played_at) }}</small>
			</li>
		</ol>
	</UIDialog>
</template>

<style scoped>
p {
	color: var(--color-text-muted);
	margin: 0;
	padding: 1rem;
	text-align: center;
}

ol {
	list-style: none;
	margin: 0;
	padding: 0;
}

li {
	align-items: center;
	border-bottom: 1px dashed var(--color-border);
	display: flex;
	gap: 0.75rem;
	padding: 0.5rem 1rem;

	&:last-child {
		border-bottom: 0;
	}
}

img {
	flex-shrink: 0;
	height: 44px;
	object-fit: cover;
	width: 44px;
}

small {
	color: var(--color-accent);
	flex-shrink: 0;
	font-size: inherit;
}

.song {
	display: flex;
	flex: 1;
	flex-direction: column;
	min-width: 0;

	& > * {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
}

.byline {
	color: var(--color-text-muted);
}
</style>
