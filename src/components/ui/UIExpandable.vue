<script setup lang="ts">
/** The row at the bottom of a card that opens a list. */
const { open = false } = defineProps<{
	/** null for nothing to open, which leaves the space empty so the card is as tall as its neighbours */
	label: string | null;
	open?: boolean;
}>();
</script>

<template>
	<div v-if="label === null" class="ui-expandable space" />
	<!-- <details> gives the toggle and the keyboard/AT behaviour for free. -->
	<details v-else class="ui-expandable hue" :open="open">
		<summary class="row">{{ label }}</summary>
		<slot />
	</details>
</template>

<style scoped>
.row {
	border-top: 1px dashed var(--color-border);
	color: var(--color-text-muted);
	line-height: 1.4;
	margin: 0;
	overflow: hidden;
	padding: 0.35rem 0.75rem 0.45rem;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.space {
	box-sizing: border-box;
	/* .row's line, padding and border */
	height: calc(1.4em + 0.8rem + 1px);
}

summary {
	cursor: pointer;
	list-style: none;

	&.row {
		color: var(--lit);
	}

	&::-webkit-details-marker {
		display: none;
	}

	&::before {
		color: var(--lit-active);
		content: '+ ';
	}

	[open] > &::before {
		content: '- ';
	}

	&:hover {
		background: color-mix(in srgb, var(--lit) 18%, transparent);
	}

	&:focus-visible {
		outline: 2px solid var(--color-accent);
		outline-offset: -2px;
	}
}
</style>
