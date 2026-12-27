<script setup lang="ts">
const { level = 2 } = defineProps<{ level?: 1 | 2 | 3 }>();
</script>

<template>
	<component :is="`h${level}`" class="ui-heading"><slot /></component>
</template>

<style scoped>
.ui-heading {
	/* cycles along with the panel it is in */
	color: var(--lit, var(--color-primary));
	font-family: var(--font-head);
	font-size: 16px;
	font-weight: normal;
	letter-spacing: 0.06em;
	line-height: 1.25;
	margin: 0;
	min-width: 0;
	overflow-wrap: anywhere;
	text-shadow: 0 0 8px color-mix(in srgb, var(--lit, var(--color-primary)) 53%, transparent);
	text-transform: uppercase;

	&::before {
		color: var(--lit-active, var(--color-active));
		content: '[ ' / '';
	}

	&::after {
		color: var(--lit-active, var(--color-active));
		content: ' ]' / '';
	}
}
</style>
