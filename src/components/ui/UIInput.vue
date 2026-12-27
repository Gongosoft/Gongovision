<script setup lang="ts">
import { computed, useAttrs, useTemplateRef } from 'vue';
import type { StyleValue } from 'vue';

defineOptions({ inheritAttrs: false });
defineProps<{
	/** what the field is for, read out but not shown */
	label: string;
	multiline?: boolean;
}>();

// layout is about the whole box; anything else is meant for the field in it
const attributes = useAttrs();
const fieldAttributes = computed(() => {
	const { class: _class, style: _style, ...rest } = attributes;
	return rest;
});

const model = defineModel<string>({ required: true });
const field = useTemplateRef<HTMLInputElement | HTMLTextAreaElement>('field');

defineExpose({ focus: (): void => field.value?.focus() });
</script>

<template>
	<label class="ui-input hue" :class="$attrs.class" :style="$attrs.style as StyleValue">
		<slot name="before" />
		<textarea v-if="multiline" ref="field" v-model="model" v-bind="fieldAttributes" :aria-label="label" />
		<input v-else ref="field" v-model="model" v-bind="fieldAttributes" :aria-label="label" />
		<slot name="after" />
	</label>
</template>

<style scoped>
.ui-input {
	align-items: center;
	background: var(--color-bg);
	border: 1px solid var(--lit);
	box-sizing: border-box;
	color: var(--color-text-muted);
	display: flex;
	gap: 0.5rem;
	min-width: 0;
	padding: 0 0.6rem;

	&:focus-within {
		animation-play-state: running;
		box-shadow: inset 0 0 12px color-mix(in srgb, var(--lit) 25%, transparent);
	}
}

input,
textarea {
	appearance: none;
	background: none;
	border: 0;
	color: var(--color-text);
	flex: 1;
	font: 14px / 1.4 var(--font-body);
	min-width: 0;
	outline: none;
	padding: 0.4rem 0;
	resize: none;

	/* anything smaller than 16px makes iOS zoom in on the field */
	@media (pointer: coarse) {
		font-size: 16px;
	}

	&::placeholder {
		color: var(--color-text-muted);
		opacity: 1;
	}

	&::-webkit-search-cancel-button {
		appearance: none;
	}
}
</style>
