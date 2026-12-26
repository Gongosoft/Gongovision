<script setup lang="ts">
import MenuTile from '@/components/MenuTile.vue';
import backSVG from '@/assets/images/arrow-left.svg?raw';
import { computed } from 'vue';
import { get } from '@vueuse/core';
import { useRoute } from 'vue-router';
import { useMenu } from '@/composables/useMenu.ts';

const route = useRoute();
const { items, canGoBack, back } = useMenu();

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
	<nav id="menu" :style="{ '--half-columns': columns * 2 }">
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
	<a v-if="route.meta.menu === 'home'" id="dmca" href="mailto:contact@gongo.tv?subject=DMCA">DMCA</a>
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
	border-radius: 0.25rem;
	bottom: 0.75rem;
	color: var(--color-text-secondary);
	font-size: 0.8rem;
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
