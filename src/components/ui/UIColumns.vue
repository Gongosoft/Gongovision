<script setup lang="ts" generic="T">
import { animate, stagger } from 'animejs';
import { get, usePreferredReducedMotion, useRafFn, useResizeObserver } from '@vueuse/core';
import { computed, onBeforeUnmount, onMounted, onUpdated, ref, useTemplateRef, watch } from 'vue';
import type { JSAnimation } from 'animejs';

/**
 * Cards in columns that grow on their own: when one gets taller, only what is below it moves.
 *
 * New cards fade in one after another, and ones that were already there slide to their new place.
 */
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

// ------------------------------------------------------------------ moving the cards

const motion = usePreferredReducedMotion();
let moving: JSAnimation[] = [];
/** the columns as they are on the page, which `columns` is ahead of until it is rendered */
let drawn: T[][] = [];
/** where the cards in view were before the items changed */
let before = new Map<string, DOMRect>();

/** takes the finished animation's styles off the cards again */
function cleanUp(animation: JSAnimation): void {
	animation.revert();
}

function stopMoving(): void {
	for (const animation of moving) {
		cleanUp(animation);
	}
	moving = [];
}

/** Only cards in view: there can be hundreds, and nobody sees the others move. */
function cardsInView(): { key: string; card: HTMLElement; box: DOMRect }[] {
	return drawn.flatMap((column, index) => {
		const cards = get(root)?.children[index]?.children ?? [];
		const found = [];
		for (const [row, item] of column.entries()) {
			const card = cards[row];
			const box = card?.getBoundingClientRect();
			if (!box || box.top > window.innerHeight) {
				break;
			}
			if (box.bottom > 0) {
				found.push({ key: itemKey(item), card: card as HTMLElement, box });
			}
		}
		return found;
	});
}

function moveCards(): void {
	stopMoving();
	// this runs before onUpdated does
	drawn = get(columns);
	if (get(motion) === 'reduce') {
		return;
	}
	const entering: { card: HTMLElement; box: DOMRect }[] = [];
	for (const { key, card, box } of cardsInView()) {
		const old = before.get(key);
		if (!old) {
			entering.push({ card, box });
		} else if (old.left !== box.left || old.top !== box.top) {
			const from = { x: [old.left - box.left, 0], y: [old.top - box.top, 0] };
			moving.push(animate(card, { ...from, duration: 350, ease: 'outQuart', onComplete: cleanUp }));
		}
	}
	if (entering.length > 0) {
		// in reading order, instead of column by column
		const cards = entering.toSorted((a, b) => a.box.top - b.box.top || a.box.left - b.box.left);
		moving.push(
			animate(
				cards.map(({ card }) => card),
				{
					opacity: [0, 1],
					y: [16, 0],
					duration: 300,
					ease: 'outQuart',
					delay: stagger(15),
					onComplete: cleanUp
				}
			)
		);
	}
}

watch(
	() => items,
	() => {
		before = new Map(cardsInView().map(({ key, box }) => [key, box]));
	},
	{ flush: 'sync' }
);
onUpdated(() => {
	drawn = get(columns);
});
watch(() => items, moveCards, { flush: 'post' });

// Not in onMounted itself: that is before a remembered scroll position is restored.
const { resume: moveNextFrame } = useRafFn(moveCards, { immediate: false, once: true });
onMounted(moveNextFrame);
onBeforeUnmount(stopMoving);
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
