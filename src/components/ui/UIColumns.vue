<script setup lang="ts" generic="T">
import { get, useResizeObserver } from '@vueuse/core';
import { computed, onMounted, ref, useTemplateRef, watch } from 'vue';

/** Cards in columns that grow on their own: when one gets taller, only what is below it moves. */
const { items, itemKey, minWidth } = defineProps<{
	items: T[];
	itemKey: (item: T) => string;
	/** of a column, in rem */
	minWidth: number;
}>();
defineSlots<{ default: (props: { item: T }) => unknown }>();

const root = useTemplateRef<HTMLElement>('root');
const count = ref(1);

function measure(): void {
	const element = get(root);
	if (element && element.clientWidth > 0) {
		const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
		const gap = Number.parseFloat(getComputedStyle(element).columnGap);
		count.value = Math.max(Math.floor((element.clientWidth + gap) / (minWidth * rem + gap)), 1);
	}
}

// Before the first paint, and before a remembered scroll position is restored.
onMounted(measure);
useResizeObserver(root, measure);
watch(() => minWidth, measure);

/** dealt out from left to right, so nothing changes columns when a card grows */
const columns = computed(() =>
	Array.from({ length: get(count) }, (_, column) => items.filter((_item, index) => index % get(count) === column))
);
</script>

<template>
	<div ref="root" class="ui-columns">
		<div v-for="(column, index) in columns" :key="index" class="column">
			<template v-for="item in column" :key="itemKey(item)"><slot :item="item" /></template>
		</div>
	</div>
</template>

<style scoped>
.ui-columns {
	--gap: 1rem;
	align-items: flex-start;
	display: flex;
	gap: var(--gap);

	@media (max-width: 480px) {
		--gap: 0.5rem;
	}
}

.column {
	display: flex;
	flex: 1 1 0;
	flex-direction: column;
	gap: var(--gap);
	min-width: 0;
}
</style>
