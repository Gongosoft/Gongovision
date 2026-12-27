<script setup lang="ts" generic="T extends string">
defineProps<{
	tabs: { value: T; label: string; count?: number }[];
	/** id of what the tabs switch */
	controls?: string;
}>();

const model = defineModel<T>({ required: true });
</script>

<template>
	<div class="ui-tabs" role="tablist">
		<button
			v-for="tab in tabs"
			:key="tab.value"
			type="button"
			class="hue"
			role="tab"
			:aria-selected="model === tab.value"
			:aria-controls="controls"
			@click="model = tab.value">
			{{ tab.label }}<span v-if="tab.count !== undefined" class="count">{{ tab.count }}</span>
		</button>
	</div>
</template>

<style scoped>
.ui-tabs {
	border: 1px solid var(--lit, var(--color-primary));
	display: flex;

	& button {
		all: unset;
		align-items: center;
		color: var(--color-text-muted);
		cursor: pointer;
		display: flex;
		font: 14px / 1.2 var(--font-head);
		gap: 0.6em;
		letter-spacing: 0.06em;
		padding: 0.35rem 0.75rem;
		text-transform: uppercase;

		&:hover {
			background: color-mix(in srgb, var(--lit) 18%, transparent);
			color: var(--color-text);
		}

		&:focus-visible {
			outline: 2px solid var(--color-accent);
			outline-offset: -2px;
		}

		&[aria-selected='true'] {
			background: var(--lit-active);
			color: var(--color-bg);
		}
	}
}

.count {
	font-family: var(--font-body);
	letter-spacing: 0;
	opacity: 0.75;

	@media (max-width: 480px) {
		display: none;
	}
}
</style>
