<script setup lang="ts">
import UIHeading from '@/components/ui/UIHeading.vue';
import type { Component } from 'vue';

/** The box everything sits in: two cut corners, a hairline edge and faint scanlines behind the content. */
const { as = 'section', title = undefined } = defineProps<{
	/** element or component, eg. RouterLink for a card that is one big link */
	as?: string | Component;
	title?: string;
	/** has something to click in it, so the edge shows where keyboard focus is */
	interactive?: boolean;
}>();
</script>

<template>
	<component :is="as" class="ui-panel hue" :class="{ interactive }">
		<header v-if="title || $slots.actions" class="ui-panel-header">
			<UIHeading v-if="title">{{ title }}</UIHeading>
			<slot name="actions" />
		</header>
		<slot />
	</component>
</template>

<style scoped>
.ui-panel {
	--cut: 14px;
	--edge: var(--lit);
	box-sizing: border-box;
	/* 1px past the straight edges, which would otherwise lose their line whenever the size isn't in whole pixels */
	clip-path: polygon(
		-1px -1px,
		calc(100% - var(--cut) - 1px) -1px,
		calc(100% + 1px) calc(var(--cut) + 1px),
		calc(100% + 1px) calc(100% + 1px),
		calc(var(--cut) + 1px) calc(100% + 1px),
		-1px calc(100% - var(--cut) - 1px)
	);
	color: var(--color-text);
	font-family: var(--font-body);
	font-size: 14px;
	isolation: isolate;
	line-height: 1.4;
	min-width: 0;
	padding: 1px;
	position: relative;
	text-decoration: none;

	&::before {
		background:
			repeating-linear-gradient(to bottom, transparent 0 2px, rgb(0 0 0 / 0.18) 2px 3px),
			linear-gradient(var(--color-surface-alt), var(--color-surface));
		content: '';
		inset: 0;
		position: absolute;
		z-index: -1;
	}

	/* The edge, on top so that pictures don't cover it at the cut corners. */
	&::after {
		--line: transparent calc(50% - 1px), var(--edge) 0 calc(50% + 1px), transparent 0;
		background:
			linear-gradient(to top right, var(--line)) top right,
			linear-gradient(to top right, var(--line)) bottom left;
		background-origin: border-box;
		background-repeat: no-repeat;
		background-size: var(--cut) var(--cut);
		border: 1px solid var(--edge);
		box-sizing: border-box;
		content: '';
		inset: 0;
		pointer-events: none;
		position: absolute;
	}

	&.interactive {
		outline: none;

		&:is(:focus-visible, :has(:focus-visible)) {
			--edge: var(--color-accent);
		}
	}
}

.ui-panel-header {
	align-items: center;
	border-bottom: 1px solid var(--color-border-light);
	display: flex;
	gap: 0.75rem;
	justify-content: space-between;
	padding: 0.6rem 1rem;
}
</style>
