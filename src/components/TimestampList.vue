<script setup lang="ts">
import { RouterLink } from 'vue-router';
import { formatTimestamp } from '@/utils/format.ts';

export interface TimestampRow {
	key: string;
	/** null when it can't be played */
	to: string | null;
	seconds: number;
	title: string;
	detail?: string | null;
	/** everything, for when it doesn't fit */
	tooltip: string;
	faded?: boolean;
}

/** Moments in streams, one line each: when, then what. */
defineProps<{ rows: TimestampRow[] }>();
</script>

<template>
	<ul class="timestamp-list">
		<li v-for="row in rows" :key="row.key">
			<component
				:is="row.to ? RouterLink : 'span'"
				class="row"
				:class="{ faded: row.faded || !row.to }"
				:title="row.tooltip"
				v-bind="row.to ? { to: row.to } : {}">
				<span class="time">{{ formatTimestamp(row.seconds) }}</span>
				<span class="title">{{ row.title }}</span>
				<span v-if="row.detail" class="detail">{{ row.detail }}</span>
			</component>
		</li>
	</ul>
</template>

<style scoped>
.timestamp-list {
	border-top: 1px dashed var(--color-border);
	list-style: none;
	margin: 0;
	max-height: 16rem;
	overflow-y: auto;
	padding: 0.25rem 0;
	scrollbar-color: var(--color-border-light) transparent;
}

.row {
	align-items: baseline;
	color: inherit;
	display: flex;
	gap: 0.6rem;
	padding: 0.2rem 0.75rem;
	text-decoration: none;

	&.faded {
		opacity: 0.55;
	}

	&:is(a):is(:hover, :focus-visible) {
		background: var(--color-hover);
		opacity: 1;
		outline: none;
	}
}

.time {
	color: var(--color-accent);
	flex-shrink: 0;
}

.title,
.detail {
	min-width: 0;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.detail {
	color: var(--color-text-muted);
	flex: 1 2 0;
}
</style>
