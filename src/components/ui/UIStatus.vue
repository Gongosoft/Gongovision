<script setup lang="ts">
import UIPanel from '@/components/ui/UIPanel.vue';

/** A line about the state of things: loading, empty or gone wrong. Actions go in the slot. */
const { error = false } = defineProps<{ message: string; error?: boolean }>();
</script>

<template>
	<UIPanel as="div" class="ui-status" :class="{ error }" role="status">
		<span>{{ message }}</span>
		<slot />
	</UIPanel>
</template>

<style scoped>
.ui-status {
	--cut: 8px;
	align-items: center;
	display: flex;
	flex-wrap: wrap;
	gap: 0.75rem;
	justify-content: center;
	margin-inline: auto;
	max-width: calc(100vw - 2rem);
	padding: 0.7rem 1.1rem;
	width: fit-content;

	&.error > span {
		color: var(--color-error);
	}
}
</style>
