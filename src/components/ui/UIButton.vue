<script setup lang="ts">
import { computed } from 'vue';
import { RouterLink } from 'vue-router';
import type { RouteLocationRaw } from 'vue-router';

const {
	to = undefined,
	href = undefined,
	active = undefined,
	variant = 'default',
	count = undefined
} = defineProps<{
	/** a page on this site */
	to?: RouteLocationRaw;
	/** anywhere else */
	href?: string;
	/** makes it a toggle, and says whether it is on */
	active?: boolean;
	/** `primary` for the one thing to do, `plain` for text-like actions */
	variant?: 'default' | 'primary' | 'plain';
	/** a number after the label */
	count?: number;
}>();

const tag = computed(() => {
	if (to) {
		return RouterLink;
	}
	return href === undefined ? 'button' : 'a';
});
const attributes = computed(() => {
	if (to) {
		return { to };
	}
	return href === undefined ? { 'type': 'button', 'aria-pressed': active } : { href };
});
</script>

<template>
	<component :is="tag" class="ui-button hue" :class="[variant, { active }]" v-bind="attributes">
		<slot /><span v-if="count !== undefined" class="count">{{ count }}</span>
	</component>
</template>

<style scoped>
.ui-button {
	align-items: center;
	appearance: none;
	background: var(--color-surface);
	border: 1px solid var(--lit);
	border-radius: 0;
	box-sizing: border-box;
	color: var(--color-text);
	cursor: pointer;
	display: inline-flex;
	font: 14px / 1.2 var(--font-body);
	gap: 0.5em;
	justify-content: center;
	margin: 0;
	padding: 0.35rem 0.65rem;
	text-decoration: none;

	&:hover:not(:disabled) {
		background: color-mix(in srgb, var(--lit) 18%, var(--color-surface));
	}

	&:focus-visible {
		outline: 2px solid var(--color-accent);
		outline-offset: 1px;
	}

	&:disabled {
		cursor: not-allowed;
		opacity: 0.45;
	}

	&.primary {
		border-color: var(--lit-active);
		box-shadow: inset 0 0 12px color-mix(in srgb, var(--lit-active) 18%, transparent);
		color: var(--lit-active);

		&:hover:not(:disabled) {
			background: color-mix(in srgb, var(--lit-active) 16%, transparent);
			border-color: var(--lit-active);
		}
	}

	&.active,
	&.active:hover:not(:disabled) {
		background: var(--lit-active);
		border-color: var(--lit-active);
		color: var(--color-bg);
	}

	&.plain {
		background: none;
		border-color: transparent;
		color: var(--lit);
	}
}

.count {
	color: var(--color-text-muted);

	.active & {
		color: inherit;
		opacity: 0.7;
	}
}
</style>
