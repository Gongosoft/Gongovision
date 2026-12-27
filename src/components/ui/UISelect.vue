<script setup lang="ts">
defineProps<{
	/** value -> label */
	options: Record<string, string>;
	/** what is being picked, read out but not shown */
	label: string;
}>();

const model = defineModel<string>({ required: true });
</script>

<template>
	<select v-model="model" class="ui-select hue" :aria-label="label">
		<option v-for="(text, value) in options" :key="value" :value="value">
			{{ text }}
		</option>
	</select>
</template>

<style scoped>
.ui-select {
	appearance: none;
	/* the arrow that `appearance: none` takes away */
	background: var(--color-surface) conic-gradient(from -45deg at 50% 100%, var(--lit) 90deg, #0000 0) right 0.6rem
		center / 10px 5px no-repeat;
	border: 1px solid var(--lit);
	border-radius: 0;
	color: var(--color-text);
	cursor: pointer;
	font: 14px / 1.2 var(--font-body);
	max-width: 100%;
	padding: 0.35rem 1.9rem 0.35rem 0.65rem;

	&:focus-visible {
		outline: 2px solid var(--color-accent);
		outline-offset: 1px;
	}
}

option {
	background: var(--color-surface);
}
</style>
