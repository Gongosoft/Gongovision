<script setup lang="ts">
import osmoBased from '@/assets/images/emotes/7tv/osmoBased.avif';
import { useGuideTheme } from '@/composables/useGuideTheme.ts';
import { computed, nextTick, ref, shallowRef, useTemplateRef, watch } from 'vue';
import {
	promiseTimeout,
	useDevicePixelRatio,
	useEventListener,
	useMediaQuery,
	useResizeObserver,
	useTimeoutFn
} from '@vueuse/core';
import type { GuideRow } from '@/lib/schedule/timeline.ts';

const {
	rows,
	clock,
	stale = false
} = defineProps<{
	rows: GuideRow[];
	/** wall-clock time for the header */
	clock: number;
	stale?: boolean;
}>();

const open = defineModel<boolean>('open', { required: true });

const root = useTemplateRef<HTMLElement>('root');
const panel = useTemplateRef<HTMLElement>('panel');
const list = useTemplateRef<HTMLElement>('list');
const closeButton = useTemplateRef<HTMLButtonElement>('closeButton');

const reduceMotion = useMediaQuery('(prefers-reduced-motion: reduce)');

const guideTheme = useGuideTheme();
const { theme, credit } = guideTheme;

/**
 * Mac theme art is drawn at a whole number of screen pixels per theme pixel, so it stays sharp:
 * about 2 CSS pixels in a big player, about 1 in a small one (the CSS picks between them).
 */
const { pixelRatio } = useDevicePixelRatio();
const themeStyle = computed(() => {
	const ratio = pixelRatio.value || 1;
	const pixels = (target: number): string => `${Math.max(1, Math.round(target * ratio)) / ratio}px`;
	return { ...guideTheme.vars.value, '--kpx-big': pixels(2), '--kpx-small': pixels(1), '--kfo': pixels(1) };
});

/** times are shown in the viewer's own time zone and format */
const timeFormat = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
/** the clock also names the zone (e.g. "11:05 PM PST"), so it's clear the times are the viewer's own */
const clockFormat = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit', timeZoneName: 'short' });

/** the time and the zone apart, so the narrowest layout can drop the zone */
const clockLabel = computed(() => {
	const parts = clockFormat.formatToParts(clock);
	return {
		time: parts
			.filter((part) => part.type !== 'timeZoneName')
			.map((part) => part.value)
			.join('')
			.trim(),
		zone: parts.find((part) => part.type === 'timeZoneName')?.value ?? ''
	};
});

function timeLabel(row: GuideRow): string {
	if (row.state === 'now') {
		return 'NOW';
	}
	if (row.type === 'intermission') {
		return '';
	}
	const time = timeFormat.format(row.start);
	return row.state === 'next' ? `~${time}` : time;
}

/** stays true while the closing animation runs, after `open` has gone false */
const shown = ref(false);
/** the panel is hidden while the outlines zoom */
const zooming = ref(false);
/** each open or close bumps this, so an older animation stops where it is */
let animation = 0;

function close(): void {
	open.value = false;
}

/**
 * The NOW row stays in the middle of the list (as far as the list can scroll) until the viewer
 * scrolls it themselves: on open, when the font loads, when the player is resized or rotated,
 * and when NOW moves on to the next row.
 */
let followNow = true;
let lastScrollTop = -1;

function scrollToNow(): void {
	const container = list.value;
	const row = container?.querySelector<HTMLElement>('[data-now]');
	if (!followNow || !container || !row) {
		return;
	}
	container.scrollTop = row.offsetTop - (container.clientHeight - row.offsetHeight) / 2;
	lastScrollTop = container.scrollTop;
}

/** a scroll we didn't make is the viewer's, so stop following NOW until the guide is reopened */
function onListScroll(): void {
	if (list.value && Math.abs(list.value.scrollTop - lastScrollTop) > 2) {
		followNow = false;
	}
}

useResizeObserver(list, scrollToNow);

const nowKey = computed(() => rows.find((row) => row.state === 'now')?.key);

/** the NOW row flickers like a channel change when the show changes while the guide is open */
const switching = ref<string | null>(null);
const switchEnd = useTimeoutFn(() => (switching.value = null), 700, { immediate: false });

watch(nowKey, async (key, previous) => {
	if (shown.value && key && previous && !reduceMotion.value) {
		switching.value = key;
		switchEnd.start();
	}
	await nextTick();
	scrollToNow();
});

/** a new theme can bring a new font, which changes the rows' heights */
watch(theme, async () => {
	if (!shown.value) {
		return;
	}
	await nextTick();
	await document.fonts.ready;
	scrollToNow();
});

// ------------------------------------------------------------------ opening and closing

interface Box {
	left: number;
	top: number;
	width: number;
	height: number;
}

const ZOOM_STEPS = 7;
const ZOOM_FRAME_MS = 45;
const ZOOM_TRAIL = 3;

const zoomBoxes = shallowRef<(Box & { key: number })[]>([]);

function lerp(from: number, to: number, t: number): number {
	return from + (to - from) * t;
}

function boxOf(element: Element | null | undefined, origin: DOMRect): Box | null {
	const rect = element?.getBoundingClientRect();
	if (!rect?.width || !rect.height) {
		return null;
	}
	return { left: rect.left - origin.left, top: rect.top - origin.top, width: rect.width, height: rect.height };
}

/**
 * The classic window zoom: hollow outlines step between the Guide button and the panel at a
 * low frame rate, the last few staying as a trail. Skipped when motion is reduced.
 */
async function zoom(direction: 'open' | 'close', run: number): Promise<void> {
	const origin = root.value?.getBoundingClientRect();
	const target = origin && boxOf(panel.value, origin);
	if (!origin || !target || reduceMotion.value) {
		return;
	}
	const button = boxOf(document.querySelector('[data-guide-button]'), origin) ?? {
		left: origin.width / 2 - 8,
		top: origin.height / 2 - 8,
		width: 16,
		height: 16
	};
	const [from, to] = direction === 'open' ? [button, target] : [target, button];
	for (let step = 1; step <= ZOOM_STEPS; step++) {
		if (run !== animation) {
			return;
		}
		// ease out: big jumps first, then settling into place
		const t = 1 - (1 - step / ZOOM_STEPS) ** 2;
		const box = {
			key: step,
			left: lerp(from.left, to.left, t),
			top: lerp(from.top, to.top, t),
			width: lerp(from.width, to.width, t),
			height: lerp(from.height, to.height, t)
		};
		zoomBoxes.value = [...zoomBoxes.value.slice(-(ZOOM_TRAIL - 1)), box];
		// one frame after another, on purpose
		// oxlint-disable-next-line eslint/no-await-in-loop
		await promiseTimeout(ZOOM_FRAME_MS);
	}
	zoomBoxes.value = [];
}

let returnFocus: HTMLElement | null = null;

watch(
	open,
	async (isOpen) => {
		const run = ++animation;
		zoomBoxes.value = [];
		if (isOpen) {
			if (!shown.value) {
				returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
			}
			shown.value = true;
			zooming.value = true;
			followNow = true;
			// the saved theme, if it isn't the default, but don't hold the guide up for long
			await Promise.race([guideTheme.start(), promiseTimeout(800)]);
			if (run !== animation) {
				return;
			}
			await nextTick();
			scrollToNow();
			await zoom('open', run);
			if (run !== animation) {
				return;
			}
			zooming.value = false;
			await nextTick();
			closeButton.value?.focus({ preventScroll: true });
			// row heights change once the guide's font has loaded
			await document.fonts.ready;
			scrollToNow();
		} else if (shown.value) {
			zooming.value = true;
			await zoom('close', run);
			if (run !== animation) {
				return;
			}
			shown.value = false;
			zooming.value = false;
			if (returnFocus?.isConnected) {
				returnFocus.focus({ preventScroll: true });
			}
			returnFocus = null;
		}
	},
	{ immediate: true }
);

// ------------------------------------------------------------------ keyboard

/** keep Tab inside the panel */
function trapTab(event: KeyboardEvent): void {
	const focusable = [...(panel.value?.querySelectorAll<HTMLElement>('a[href], button') ?? [])];
	const [first] = focusable;
	const last = focusable.at(-1);
	if (!first || !last) {
		return;
	}
	// the panel itself takes focus when a blank spot is clicked
	const onPanel = document.activeElement === panel.value;
	if (event.shiftKey && (document.activeElement === first || onPanel)) {
		event.preventDefault();
		last.focus();
	} else if (!event.shiftKey && (document.activeElement === last || onPanel)) {
		event.preventDefault();
		first.focus();
	}
}

/** Esc and G close; every other key stays here so the player's hotkeys don't fire behind the guide */
function onKeydown(event: KeyboardEvent): void {
	const plain = !event.ctrlKey && !event.metaKey && !event.altKey;
	if (event.key === 'Escape' || (plain && event.key.toLowerCase() === 'g')) {
		event.preventDefault();
		close();
	} else if (event.key === 'Tab') {
		trapTab(event);
	}
	event.stopPropagation();
}

// backup for when focus has somehow left the guide: Esc still closes it
useEventListener(window, 'keydown', (event: KeyboardEvent) => {
	if (open.value && event.key === 'Escape' && !panel.value?.contains(document.activeElement)) {
		event.preventDefault();
		close();
	}
});
</script>

<template>
	<div
		v-if="shown"
		ref="root"
		class="tv-guide"
		:class="{ zooming }"
		:data-family="theme.family"
		:data-theme="theme.id"
		:style="themeStyle"
		data-interactive
		@click.stop="close"
		@keydown="onKeydown"
		@wheel.stop
		@mousedown.stop>
		<section
			ref="panel"
			class="panel"
			role="dialog"
			aria-modal="true"
			aria-label="TV guide"
			tabindex="-1"
			data-interactive
			@click.stop>
			<header class="header">
				<span class="brand">
					<button
						type="button"
						class="theme-button"
						:title="credit"
						:aria-label="`Change the guide's look. ${credit}`"
						@click="guideTheme.cycle()">
						<img class="logo" :src="osmoBased" alt="" width="128" height="128" />
					</button>
					<span class="brand-name">GONGO.TV GUIDE</span>
				</span>
				<time class="clock" :datetime="new Date(clock).toISOString()">
					{{ clockLabel.time }}<span v-if="clockLabel.zone" class="zone">&nbsp;{{ clockLabel.zone }}</span>
				</time>
				<button
					ref="closeButton"
					type="button"
					class="close"
					aria-label="Close guide"
					title="Close (G)"
					@click="close">
					✕
				</button>
			</header>
			<ol ref="list" class="rows" @scroll.passive="onListScroll">
				<li
					v-for="row in rows"
					:key="row.key"
					class="row"
					:class="[row.state, row.type, { switching: row.key === switching }]"
					:data-now="row.state === 'now' ? '' : undefined"
					:aria-current="row.state === 'now' ? 'true' : undefined">
					<template v-if="row.type === 'intermission'">
						<span class="time">{{ timeLabel(row) }}</span>
						<span class="gap-label">Intermission</span>
					</template>
					<template v-else>
						<span class="time">{{ timeLabel(row) }}</span>
						<span class="title">
							<a v-if="row.url" :href="row.url" target="_blank" rel="noopener noreferrer">
								{{ row.title }}<span class="cue" aria-hidden="true">&nbsp;↗</span>
							</a>
							<template v-else>{{ row.title }}</template>
						</span>
						<span v-if="row.state === 'now' && row.progress !== null" class="bar" aria-hidden="true">
							<span class="fill" :style="{ width: `${row.progress * 100}%` }"></span>
						</span>
					</template>
				</li>
			</ol>
			<footer class="footer">
				<span>Times are approximate -- There's no guarantee</span>
				<span v-if="stale" class="stale">Schedule may be out of date</span>
			</footer>
		</section>
		<span
			v-for="box in zoomBoxes"
			:key="box.key"
			class="zoom-box"
			aria-hidden="true"
			:style="{
				left: `${box.left}px`,
				top: `${box.top}px`,
				width: `${box.width}px`,
				height: `${box.height}px`
			}"></span>
	</div>
</template>

<style scoped>
/* ------------------------------------------------------------------ the guide's own look */

.tv-guide {
	/* roles every theme sets */
	--g-bg: #1a0a30;
	--g-cell: #241040;
	--g-header: #34175e;
	--g-line: #5c3d91;
	--g-text: #ece4ff;
	--g-muted: #a08cc8;
	--g-accent: var(--color-accent, #fff942);
	--g-clock: var(--g-accent);
	--g-link: var(--g-accent);

	align-items: center;
	background: rgba(8, 0, 20, 0.62);
	display: flex;
	/* each theme uses two of the site's fonts: one for the schedule, one for the title or the small print */
	--g-font: 'VCR OSD';
	--g-font-title: var(--g-font);
	--g-font-note: 'RuneScape Bold';
	/* RuneScape draws small: the small print is an eighth larger to match */
	--g-note-size: 1.125em;

	font-family: var(--g-font), monospace;
	/* the layout follows the player's size, not the screen's: on a phone in landscape the player is narrow */
	container-type: size;
	inset: 0;
	justify-content: center;
	position: absolute;
	/* above the player's controls (z-index 30) and play/pause flash (z-index 20) */
	z-index: 40;

	&.zooming .panel {
		visibility: hidden;
	}
}

.panel {
	background: var(--g-bg);
	border: 2px solid var(--g-line);
	box-shadow:
		0 0 0 1px #000,
		0 8px 32px rgba(0, 0, 0, 0.6);
	box-sizing: border-box;
	color: var(--g-text);
	display: flex;
	flex-direction: column;
	font-size: 16px;
	margin: 1rem;
	max-height: calc(100% - 2rem);
	max-width: 640px;
	position: relative;
	width: calc(100% - 2rem);

	/* focusable only so a click on a blank spot keeps focus inside the guide */
	&:focus {
		outline: none;
	}
}

.header {
	align-items: center;
	background: var(--g-header);
	border-bottom: 2px solid var(--g-line);
	display: flex;
	gap: 1em;
	padding: 0.5em 0.75em;
}

.brand {
	align-items: center;
	display: flex;
	flex: 1;
	gap: 0.5em;
	letter-spacing: 0.08em;
	min-width: 0;
}

.brand-name {
	font-family: var(--g-font-title), monospace;
}

.theme-button {
	appearance: none;
	background: none;
	border: 0;
	cursor: pointer;
	display: flex;
	flex: none;
	margin-block: -0.25em;
	padding: 0;

	&:hover .logo {
		transform: rotate(-8deg) scale(1.08);
	}

	&:focus-visible {
		outline: 2px dotted var(--g-accent);
		outline-offset: 2px;
	}
}

.logo {
	height: 1.75em;
	transition: transform 0.15s;
	width: 1.75em;
}

.clock {
	color: var(--g-clock);
	white-space: nowrap;
}

.close {
	appearance: none;
	background: transparent;
	border: 1px solid var(--g-line);
	color: inherit;
	cursor: pointer;
	font: inherit;
	line-height: 1;
	padding: 0.25em 0.45em;

	&:hover,
	&:focus-visible {
		background: var(--g-line);
		outline: none;
	}
}

.rows {
	list-style: none;
	margin: 0;
	min-height: 0;
	overflow-y: auto;
	overscroll-behavior: contain;
	padding: 0;
	position: relative;
	scrollbar-color: var(--g-line) transparent;
}

.row {
	background: var(--g-cell);
	border-bottom: 1px solid var(--g-line);
	display: grid;
	gap: 0 0.75em;
	/* rem, so the smaller Intermission text keeps the same column */
	grid-template-columns: 6.5rem 1fr;
	padding: 0.55em 0.75em;
	position: relative;

	&.played {
		opacity: 0.5;
	}

	&.now {
		background: var(--g-now-bg, var(--g-bg));
		box-shadow: inset 4px 0 0 var(--g-accent);

		& .time {
			color: var(--g-accent);
		}
	}

	&.intermission {
		color: var(--g-muted);
		font-family: var(--g-font-note), monospace;
		font-size: var(--g-note-size);
		padding-bottom: 0.2em;
		padding-top: 0.2em;
	}
}

.time {
	border-right: 1px solid var(--g-line);
	color: var(--g-muted);
	padding-right: 0.75em;
	white-space: nowrap;
}

.title {
	overflow-wrap: anywhere;

	& a {
		color: inherit;
		text-decoration: none;

		&:hover,
		&:focus-visible {
			color: var(--g-link);
			outline: none;
			text-decoration: underline;
		}
	}
}

.cue {
	color: var(--g-muted);
	font-size: 14px;
}

.bar {
	background: var(--g-line);
	display: block;
	grid-column: 2;
	height: 4px;
	margin-top: 0.45em;
	overflow: hidden;
}

.fill {
	background: var(--g-accent);
	display: block;
	height: 100%;
	transition: width 1s linear;
}

.footer {
	border-top: 2px solid var(--g-line);
	color: var(--g-muted);
	display: flex;
	flex-wrap: wrap;
	font-family: var(--g-font-note), monospace;
	font-size: var(--g-note-size);
	gap: 0.25em 1.5em;
	justify-content: space-between;
	padding: 0.45em 0.75em;
}

.stale {
	color: var(--g-warn, var(--g-accent));
}

/* ------------------------------------------------------------------ opening, and the channel change */

/* drawn inverted over whatever is behind, like the old XOR outlines */
.zoom-box {
	border: 2px solid #fff;
	box-sizing: border-box;
	mix-blend-mode: difference;
	pointer-events: none;
	position: absolute;
}

.row.switching {
	animation: channel-change 0.7s steps(1, end);

	&::after {
		animation: static 0.7s steps(7, end);
		background: repeating-linear-gradient(
			to bottom,
			rgba(255, 255, 255, 0.18) 0 1px,
			transparent 1px 3px,
			rgba(0, 0, 0, 0.25) 3px 4px
		);
		content: '';
		inset: 0;
		opacity: 0;
		pointer-events: none;
		position: absolute;
	}
}

@keyframes channel-change {
	0% {
		filter: brightness(2.2) contrast(1.4);
		transform: translateX(3px);
	}
	14% {
		filter: none;
		opacity: 0.15;
		transform: translateX(-2px);
	}
	28% {
		filter: brightness(1.6) saturate(0);
		opacity: 1;
		transform: none;
	}
	42% {
		filter: none;
		opacity: 0.4;
		transform: translateX(1px);
	}
	57%,
	100% {
		filter: none;
		opacity: 1;
		transform: none;
	}
}

@keyframes static {
	0% {
		background-position: 0 0;
		opacity: 1;
	}
	60% {
		background-position: 0 9px;
		opacity: 0.8;
	}
	100% {
		background-position: 0 2px;
		opacity: 0;
	}
}

/* ------------------------------------------------------------------ Gongo neon, the Stream Manager panel's default */

.tv-guide[data-family='gongo'] {
	--c-top: var(--color-surface-alt);
	--c-bg: var(--color-surface);
	--c-text: var(--color-text);
	--c-muted: var(--color-text-muted);
	--c-label: var(--color-primary);
	--c-acc1: var(--color-active);
	--c-acc2: var(--color-active-soft);
	--c-acc3: var(--color-primary-soft);
	--c-amber: var(--color-accent);
	--c-line: var(--color-border);

	--g-bg: var(--c-bg);
	--g-cell: transparent;
	--g-header: transparent;
	--g-line: var(--c-line);
	--g-text: var(--c-text);
	--g-muted: var(--c-muted);
	--g-accent: var(--c-acc1);
	--g-now-bg: color-mix(in srgb, var(--c-acc1) 7%, transparent);
	--g-clock: var(--c-acc2);
	--g-link: var(--c-acc3);
	--g-warn: var(--c-amber);

	& .panel {
		--cut: 14px;
		background: linear-gradient(180deg, var(--c-top), var(--c-bg));
		border: 0;
		box-shadow:
			inset 0 0 0 1px var(--c-line),
			inset 0 1px color-mix(in srgb, var(--c-label) 33%, transparent),
			inset 0 0 30px color-mix(in srgb, var(--c-label) 4%, transparent);
		clip-path: polygon(
			0 0,
			calc(100% - var(--cut)) 0,
			100% var(--cut),
			100% 100%,
			var(--cut) 100%,
			0 calc(100% - var(--cut))
		);

		/* scanlines */
		&::after {
			background: repeating-linear-gradient(to bottom, #0000 0 2px, #0000002e 2px 3px);
			content: '';
			inset: 0;
			pointer-events: none;
			position: absolute;
		}
	}

	& .header {
		border-bottom-color: var(--c-line);
	}

	& .brand-name {
		color: var(--c-label);
		text-shadow: 0 0 8px color-mix(in srgb, var(--c-label) 53%, transparent);

		&::before {
			color: var(--c-acc1);
			content: '[ ';
		}

		&::after {
			color: var(--c-acc1);
			content: ' ]';
		}
	}

	& .close {
		border-color: var(--c-acc1);
		box-shadow: inset 0 0 12px color-mix(in srgb, var(--c-acc1) 13%, transparent);
		color: var(--c-acc1);
		text-shadow: 0 0 8px color-mix(in srgb, var(--c-acc1) 60%, transparent);

		&:hover,
		&:focus-visible {
			background: color-mix(in srgb, var(--c-acc1) 13%, transparent);
		}
	}

	& .row.now .time {
		text-shadow: 0 0 8px color-mix(in srgb, var(--c-acc1) 60%, transparent);
	}

	& .bar {
		background: #05040a;
		box-shadow: inset 0 0 0 1px var(--c-line);
		height: 6px;
		overflow: visible;
	}

	& .fill {
		box-shadow: 0 0 10px color-mix(in srgb, var(--c-acc1) 53%, transparent);
	}
}

/* Gongo neon */
.tv-guide[data-theme='gongo'] {
	--g-font-title: 'Trek Text Beijing';
	--g-font-note: 'Trek Text Beijing';
	--g-note-size: 1em;
}

/* Gongo dusk: Gongo neon in the colours Dark Reader gave it */
.tv-guide[data-theme='gongo-dusk'] {
	--g-font-title: 'RuneScape Bold';
	--c-top: #1b1230;
	--c-bg: #130d20;
	--c-text: #e8e6e3;
	--c-muted: #7da0c6;
	--c-label: #5da4f2;
	--c-acc1: #c48f5b;
	--c-acc2: #c56fcc;
	--c-acc3: #c56fcc;
	--c-line: #4e3395;
}

/* ------------------------------------------------------------------ classic Mac OS themes */

/* fonts: bold pixel type like the classic Mac's system font, unless the theme picks its own */
.tv-guide[data-family='kaleidoscope'] {
	/* how much of the title bar's left cap is edge, before its close box, in theme pixels */
	--k-tle: 9;
	--g-font: 'RuneScape Bold';
	--g-font-note: 'RuneScape';
}

.tv-guide[data-theme='q-s-nite'] {
	--g-font: 'VCR OSD';
	--g-font-note: 'RuneScape Bold';
}

.tv-guide[data-theme='rifttech-2-0'] {
	--k-tle: 10;
	/* the right-hand gem in the title bar's right end, in theme pixels */
	--k-close-x: 22;
	--k-close-y: 8;
	--k-close-w: 14;
	--k-close-h: 15;
	--g-font: 'Trek Text Beijing';
	--g-font-title: 'Trek Titles Final Frontier';
	--g-font-note: 'Trek Titles Final Frontier';
	--g-note-size: 1em;
}

.tv-guide[data-theme='royalty'] {
	--k-tle: 7;
	/* the right-hand box in the title bar's right end, in theme pixels */
	--k-close-x: 20;
	--k-close-y: 1;
	--k-close-w: 5;
	--k-close-h: 14;
	--g-font-title: 'Trek Titles Movie 1';
	--g-font-note: 'Trek Titles Movie 1';
	--g-note-size: 1em;
}

/*
 * Drawn the way the Stream Manager panel draws them (its panel/theme/theme.css): the window frame
 * is a border-image, tiled, with the title bar laid over the top border. Sizes come from the
 * theme in theme pixels (--k-*) and are scaled by --kpx.
 */
.tv-guide[data-family='kaleidoscope'] {
	--g-bg: var(--c-bg);
	--g-cell: transparent;
	--g-header: transparent;
	--g-line: var(--c-line);
	--g-text: var(--c-text);
	--g-muted: var(--c-muted);
	--g-accent: var(--c-acc2);
	--g-now-bg: color-mix(in srgb, var(--c-acc2) 14%, transparent);
	--g-clock: var(--c-label);
	--g-link: var(--c-acc3);
	--g-warn: var(--c-amber);

	& .panel {
		--kpx: var(--kpx-big);
		--kth: calc(var(--k-th) * var(--kpx));
		--kbl: calc(var(--k-bl) * var(--kpx));
		--kbr: calc(var(--k-br) * var(--kpx));
		--kbb: calc(var(--k-bb) * var(--kpx));
		--kil: calc(var(--k-il) * var(--kpx));
		--kir: calc(var(--k-ir) * var(--kpx));
		--kfh: calc(var(--k-fh, 0) * var(--kpx));
		--kft: calc(var(--k-ft, 0) * var(--kpx));
		--ktox: calc(var(--k-tox, 0) * var(--kpx));
		--ktoxr: calc(var(--k-toxr, 0) * var(--kpx));
		--ktlw: calc(var(--k-tlw) * var(--kpx));
		--ktrw: calc(var(--k-trw) * var(--kpx));
		--ktmw: calc(var(--k-tmw) * var(--kpx));
		--ktpr: min(calc(var(--k-tpr) * var(--kpx)), calc((100% - 5em) * (1 - var(--k-tpf))));
		--kms: calc(var(--k-ms, 1) * var(--kpx));

		background: var(--c-bg) padding-box;
		border-color: transparent;
		border-image: var(--k-frame) var(--k-fs) / calc(var(--kth) + var(--kfh)) var(--kir)
			calc(var(--kbb) + var(--kft)) var(--kil) / 0 round;
		border-style: solid;
		border-width: var(--kth) var(--kbr) var(--kbb) var(--kbl);
		box-shadow: none;
		filter: drop-shadow(4px 4px 0 #00000080);
		image-rendering: pixelated;
		min-height: calc(var(--kth) + var(--kfh) + var(--kft) + var(--kbb) + 8px);
		text-shadow: var(--kfo) var(--kfo) 0 #000;

		/*
		 * the title bar art: the repeating middle and the right cap. Only the outer edge of the left
		 * cap is drawn (::after), not its close box: osmo stands in that corner instead.
		 */
		&::before {
			background:
				var(--k-tr) 100% 0 / var(--ktrw) 100% no-repeat,
				var(--k-tm) 0 0 / var(--ktmw) 100% repeat-x;
			background-clip: border-box, content-box;
			background-origin: border-box, content-box;
			box-sizing: border-box;
			content: '';
			height: var(--kth);
			image-rendering: pixelated;
			left: calc(-1 * (var(--kbl) + var(--ktox)));
			/* the middle runs from the left edge piece to the right cap, never past either */
			padding: 0 min(var(--ktpr, var(--ktrw)), var(--ktrw)) 0 calc(var(--k-tle, 3) * var(--kpx));
			pointer-events: none;
			position: absolute;
			right: calc(-1 * (var(--kbr) + var(--ktoxr)));
			top: calc(-1 * var(--kth));
			z-index: 1;
		}
	}

	/*
	 * Everything sits in the title bar, as on a real Mac window: osmo in the left corner, the name
	 * in the middle, the clock and close on the right.
	 */
	& .header {
		--k-tfs: min(16px, calc(var(--kth) * 0.7));

		background: none;
		border: 0;
		gap: 0.6em;
		height: var(--kth);
		left: calc(-1 * (var(--kbl) + var(--ktox)));
		padding: 0 calc(var(--ktrw) + 0.4em) 0 3em;
		position: absolute;
		right: calc(-1 * (var(--kbr) + var(--ktoxr)));
		top: calc(-1 * var(--kth));
		z-index: 2;
	}

	& .brand {
		align-self: stretch;
		flex: 1;
		justify-content: center;
	}

	& .brand-name {
		flex: 0 1 auto;
	}

	/* the same spot in the window's top-left corner on every theme, head sticking out above the bar */
	& .theme-button {
		left: 0.75em;
		margin: 0;
		position: absolute;
		top: -0.625em;
	}

	& .brand-name,
	& .clock,
	& .close {
		color: var(--k-tt, var(--c-text));
		font-size: var(--k-tfs);
		line-height: var(--kth);
		text-shadow:
			calc(-1 * var(--kfo)) 0 0 var(--k-tto, #000),
			var(--kfo) 0 0 var(--k-tto, #000),
			0 calc(-1 * var(--kfo)) 0 var(--k-tto, #000),
			0 var(--kfo) 0 var(--k-tto, #000),
			var(--kfo) var(--kfo) 0 var(--k-tto, #000);
	}

	& .brand-name {
		letter-spacing: 0.06em;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	& .close {
		border: 0;
		padding: 0 0.2em;

		&:hover,
		&:focus-visible {
			background: color-mix(in srgb, var(--c-text) 18%, transparent);
			outline: var(--kfo) dotted var(--c-label);
		}
	}

	/* themes that draw buttons at the right end of the title bar: the last one closes the guide */
	&:is([data-theme='royalty'], [data-theme='rifttech-2-0']) .close {
		color: transparent;
		height: calc(var(--k-close-h) * var(--kpx));
		left: calc(100% - var(--ktrw) + var(--k-close-x) * var(--kpx));
		padding: 0;
		position: absolute;
		text-shadow: none;
		top: calc(var(--k-close-y) * var(--kpx));
		width: calc(var(--k-close-w) * var(--kpx));

		/* the drawn button can be tiny: a bigger area to tap */
		&::after {
			content: '';
			inset: -6px -8px;
			position: absolute;
		}
	}

	/* the outer edge of the title bar's left cap, up to the close box (--k-tle theme pixels) */
	& .panel::after {
		background: var(--k-tl) 0 0 / var(--ktlw) 100% no-repeat;
		content: '';
		height: var(--kth);
		image-rendering: pixelated;
		left: calc(-1 * (var(--kbl) + var(--ktox)));
		pointer-events: none;
		position: absolute;
		top: calc(-1 * var(--kth));
		width: calc(var(--k-tle, 3) * var(--kpx));
		z-index: 1;
	}

	/* the theme's own progress bar: a frame, a track tile and a fill tile */
	& .bar {
		background: var(--k-track) 0 0 / auto 100% repeat-x;
		border: var(--kms) solid transparent;
		border-image: var(--k-mframe) var(--k-ms, 1) / var(--kms) / 0 stretch;
		box-sizing: content-box;
		height: calc(var(--k-fillh, 8) * var(--kpx));
		image-rendering: pixelated;
	}

	& .fill {
		background: var(--k-fill) 0 0 / auto 100% repeat-x;
		image-rendering: pixelated;
	}
}

/* ------------------------------------------------------------------ small players */

@container (max-width: 640px) {
	.panel {
		border: 0;
		height: 100%;
		margin: 0;
		max-height: 100%;
		max-width: none;
		width: 100%;
	}

	/* fits "~12:30 PM" at 16px with its padding and divider */
	.row {
		grid-template-columns: 6.25rem 1fr;
	}

	/* Gongo neon's cut corners would clip the edges of a full-size panel */
	.tv-guide[data-family='gongo'] .panel {
		--cut: 0px;
	}

	/* Mac themes keep their frame, at about one CSS pixel per theme pixel */
	.tv-guide[data-family='kaleidoscope'] .panel {
		--kpx: var(--kpx-small);
		--osmo-out: 0.625em;

		border-style: solid;
		border-width: var(--kth) var(--kbr) var(--kbb) var(--kbl);
		height: calc(100% - var(--osmo-out));
		margin-top: var(--osmo-out);
	}
}

/* a short player, such as a phone in portrait with chat below */
@container (max-height: 300px) {
	.header,
	.footer {
		padding-bottom: 0.25em;
		padding-top: 0.25em;
	}

	.row {
		padding-bottom: 0.35em;
		padding-top: 0.35em;
	}
}

/* a very narrow player, such as a phone in landscape next to chat */
@container (max-width: 360px) {
	.panel {
		font-size: 14px;
	}

	.header {
		gap: 0.6em;
	}

	.brand {
		letter-spacing: 0.02em;
	}

	/* "~12:30 PM" at 14px still fits */
	.row {
		gap: 0 0.5em;
		grid-template-columns: 5.5rem 1fr;
		padding-left: 0.5em;
		padding-right: 0.5em;
	}
}

/* the narrowest players: the zone would push the title onto two lines */
@container (max-width: 320px) {
	.zone {
		display: none;
	}
}

@media (prefers-reduced-motion: reduce) {
	.row.switching,
	.row.switching::after {
		animation: none;
	}

	.fill {
		transition: none;
	}
}
</style>
