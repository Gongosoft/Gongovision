<script setup lang="ts">
import { animate } from 'animejs';
import { onBeforeUnmount, ref, useTemplateRef } from 'vue';
import { get, usePreferredReducedMotion } from '@vueuse/core';
import type { JSAnimation } from 'animejs';

/** The row at the bottom of a card that opens a list. */
const { open = false } = defineProps<{
	/** null for nothing to open, which leaves the space empty so the card is as tall as its neighbours */
	label: string | null;
	open?: boolean;
}>();

const motion = usePreferredReducedMotion();
const details = useTemplateRef<HTMLDetailsElement>('details');
const body = useTemplateRef<HTMLElement>('body');
/** still open, but on its way out */
const closing = ref(false);
let sliding: JSAnimation | null = null;

/** Slides the list instead of the browser's jump. A click halfway turns it around. */
function toggle(event: MouseEvent): void {
	const element = get(details);
	const list = get(body);
	if (!element || !list || get(motion) === 'reduce') {
		return;
	}
	event.preventDefault();
	closing.value = element.open && !get(closing);
	const from = element.open ? list.offsetHeight : 0;
	sliding?.revert();
	element.open = true;
	sliding = animate(list, {
		height: [`${from}px`, `${get(closing) ? 0 : list.offsetHeight}px`],
		duration: 200,
		ease: 'outQuart',
		onComplete: () => {
			element.open = !get(closing);
			closing.value = false;
			sliding?.revert();
			sliding = null;
		}
	});
}

onBeforeUnmount(() => sliding?.revert());
</script>

<template>
	<div v-if="label === null" class="ui-expandable space" />
	<!-- <details> gives the toggle and the keyboard/AT behaviour for free. -->
	<details v-else ref="details" class="ui-expandable hue" :class="{ closing }" :open="open">
		<summary class="row" @click="toggle">{{ label }}</summary>
		<div ref="body" class="body"><slot /></div>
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

.body {
	overflow: hidden;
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

	[open]:not(.closing) > &::before {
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
