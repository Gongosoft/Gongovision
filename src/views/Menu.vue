<script setup lang="ts">
import DMCA from '@/components/DMCA.vue';
import MenuTile from '@/components/MenuTile.vue';
import backSVG from '@/assets/images/arrow-left.svg?raw';
import { useMenu } from '@/composables/useMenu.ts';
import { animate, spring, stagger } from 'animejs';
import { prefetchVODs } from '@/composables/useVODs.ts';
import { RouterLink, useRoute, useRouter } from 'vue-router';
import { get, usePreferredReducedMotion } from '@vueuse/core';
import { computed, onBeforeUnmount, onMounted, useTemplateRef, watch } from 'vue';
import type { JSAnimation } from 'animejs';

const route = useRoute();
const router = useRouter();
const { items, canGoBack, back } = useMenu();

/** opened by its address, so it can be linked to and the back button closes it */
const dmcaOpen = computed({
	get: () => route.name === 'DMCA',
	set: (open) => {
		// not back(), as a double click on the close button would leave the site
		if (!open && route.name === 'DMCA') {
			void router.replace('/');
		}
	}
});

// Warming the shared VOD request makes the /vods navigation instant instead of a spinner.
// Idle so it never competes with the menu's own assets.
onMounted(() => {
	if ('requestIdleCallback' in window) {
		requestIdleCallback(() => prefetchVODs());
		return;
	}
	prefetchVODs();
});

const motion = usePreferredReducedMotion();
const nav = useTemplateRef<HTMLElement>('nav');
let entrance: JSAnimation | null = null;

/** the middle of the tile that was clicked, which the next menu's tiles come out of */
let clicked: { x: number; y: number } | null = null;

function middle(element: Element): { x: number; y: number } {
	const box = element.getBoundingClientRect();
	return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
}

function rememberTile(event: MouseEvent): void {
	const tile = event.target instanceof Element ? event.target.closest('#menu > *') : null;
	clicked = tile && middle(tile);
}

/** The tiles spring out of the one that opened this menu, or out of the middle on the first visit. */
function enter(): void {
	entrance?.revert();
	entrance = null;
	const menu = get(nav);
	const tiles = [...(menu?.children ?? [])];
	if (menu && tiles.length > 0 && get(motion) !== 'reduce') {
		const origin = clicked ?? middle(menu);
		const offsets = tiles.map((tile) => {
			const { x, y } = middle(tile);
			return { x: origin.x - x, y: origin.y - y };
		});
		entrance = animate(tiles, {
			x: { from: (_tile: unknown, index = 0) => offsets[index]?.x ?? 0, to: 0 },
			y: { from: (_tile: unknown, index = 0) => offsets[index]?.y ?? 0, to: 0 },
			scale: [0.2, 1],
			opacity: { from: 0, to: 1, duration: 100, ease: 'linear' },
			ease: spring({ bounce: 0.35, duration: 350 }),
			delay: stagger(20),
			onComplete: () => entrance?.revert()
		});
	}
	clicked = null;
}

onMounted(enter);
watch(items, enter, { flush: 'post' });
onBeforeUnmount(() => entrance?.revert());

const columns = computed(() => ([2, 4].includes(get(items).length) ? 2 : 3));
const shortRow = computed(() => get(items).length % get(columns));

function gridColumn(index: number): string | undefined {
	if (!get(shortRow)) {
		return undefined;
	}
	if (index === 0) {
		return `${get(columns) - get(shortRow) + 1} / span 2`;
	}
	return index === get(shortRow) ? '1 / span 2' : undefined;
}
</script>

<template>
	<nav id="menu" ref="nav" :style="{ '--half-columns': columns * 2 }" @click.capture="rememberTile">
		<template v-for="(item, index) in items" :key="index">
			<component :is="item.component" v-if="'component' in item" :style="{ gridColumn: gridColumn(index) }" />
			<MenuTile v-else v-bind="item" :style="{ gridColumn: gridColumn(index) }" />
		</template>
		<MenuTile
			v-if="canGoBack"
			id="menu-back"
			:icon="backSVG"
			label="Back"
			@click="back"
			:style="{ gridColumn: `${columns} / span 2` }" />
	</nav>
	<template v-if="!canGoBack">
		<RouterLink id="dmca" to="/dmca">DMCA</RouterLink>
		<DMCA v-model:open="dmcaOpen" />
	</template>
</template>

<style scoped>
#menu {
	display: grid;
	grid-auto-rows: var(--menu-tile-height);
	grid-template-columns: repeat(var(--half-columns), var(--menu-half-column));
	left: 50%;
	position: fixed;
	row-gap: var(--menu-row-gap);
	top: var(--menu-top);
	transform: translateX(-50%);
	z-index: 3;

	& > * {
		grid-column: span 2;
	}

	& #menu-back {
		grid-row: 3;
		margin-top: calc(12 * var(--menu-unit));
	}
}

#dmca {
	background: rgb(0 0 0 / 0.55);
	bottom: 0.75rem;
	color: var(--color-text-secondary);
	font-size: 14px;
	left: 50%;
	padding: 0.1rem 0.35rem;
	position: fixed;
	text-decoration: none;
	transform: translateX(-50%);
	z-index: 1;

	&:hover,
	&:focus-visible {
		color: var(--color-text);
		text-decoration: underline;
	}
}
</style>
