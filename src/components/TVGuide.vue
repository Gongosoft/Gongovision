<script setup lang="ts">
import osmoBased from '@/assets/images/emotes/7tv/osmoBased.avif';
import { computed, nextTick, useTemplateRef, watch } from 'vue';
import { useEventListener, useResizeObserver } from '@vueuse/core';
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

const panel = useTemplateRef<HTMLElement>('panel');
const list = useTemplateRef<HTMLElement>('list');
const closeButton = useTemplateRef<HTMLButtonElement>('closeButton');

const timeFormat = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });

const clockLabel = computed(() => timeFormat.format(clock));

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

let returnFocus: HTMLElement | null = null;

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

watch(nowKey, async () => {
	await nextTick();
	scrollToNow();
});

watch(
	open,
	async (isOpen) => {
		if (isOpen) {
			returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
			followNow = true;
			await nextTick();
			scrollToNow();
			closeButton.value?.focus({ preventScroll: true });
			// row heights change once the guide's font has loaded
			await document.fonts.ready;
			scrollToNow();
		} else if (returnFocus?.isConnected) {
			returnFocus.focus({ preventScroll: true });
			returnFocus = null;
		}
	},
	{ immediate: true }
);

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
		v-if="open"
		class="tv-guide"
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
					<img class="logo" :src="osmoBased" alt="" width="128" height="128" />
					GONGO.TV GUIDE
				</span>
				<time class="clock" :datetime="new Date(clock).toISOString()">{{ clockLabel }}</time>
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
					:class="[row.state, row.type]"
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
							<span class="fill" :style="{ transform: `scaleX(${row.progress})` }"></span>
						</span>
					</template>
				</li>
			</ol>
			<footer class="footer">
				<span>Times are approximate</span>
				<span v-if="stale" class="stale">Schedule may be out of date</span>
			</footer>
		</section>
	</div>
</template>

<style scoped>
.tv-guide {
	--guide-bg: #1a0a30;
	--guide-cell: #241040;
	--guide-header: #34175e;
	--guide-line: #5c3d91;
	--guide-text: #ece4ff;
	--guide-muted: #a08cc8;
	--guide-accent: var(--color-accent, #fff942);

	align-items: center;
	background: rgba(8, 0, 20, 0.62);
	display: flex;
	font-family: 'VCR OSD', monospace;
	/* the layout follows the player's size, not the screen's: on a phone in landscape the player is narrow */
	container-type: size;
	inset: 0;
	justify-content: center;
	position: absolute;
	/* above the player's controls (z-index 30) and play/pause flash (z-index 20) */
	z-index: 40;
}

.panel {
	background: var(--guide-bg);
	border: 2px solid var(--guide-line);
	box-shadow:
		0 0 0 1px #000,
		0 8px 32px rgba(0, 0, 0, 0.6);
	color: var(--guide-text);
	display: flex;
	flex-direction: column;
	font-size: 16px;
	margin: 1rem;
	max-height: calc(100% - 2rem);
	max-width: 640px;
	width: calc(100% - 2rem);

	/* focusable only so a click on a blank spot keeps focus inside the guide */
	&:focus {
		outline: none;
	}
}

.header {
	align-items: center;
	background: var(--guide-header);
	border-bottom: 2px solid var(--guide-line);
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
}

.logo {
	flex: none;
	height: 1.75em;
	margin-block: -0.25em;
	width: 1.75em;
}

.clock {
	color: var(--guide-accent);
}

.close {
	appearance: none;
	background: transparent;
	border: 1px solid var(--guide-line);
	color: inherit;
	cursor: pointer;
	font: inherit;
	line-height: 1;
	padding: 0.25em 0.45em;

	&:hover,
	&:focus-visible {
		background: var(--guide-line);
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
}

.row {
	background: var(--guide-cell);
	border-bottom: 1px solid var(--guide-line);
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
		background: var(--guide-bg);
		box-shadow: inset 4px 0 0 var(--guide-accent);

		& .time {
			color: var(--guide-accent);
		}
	}

	&.intermission {
		color: var(--guide-muted);
		font-size: 14px;
		padding-bottom: 0.2em;
		padding-top: 0.2em;
	}
}

.time {
	border-right: 1px solid var(--guide-line);
	color: var(--guide-muted);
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
			color: var(--guide-accent);
			outline: none;
			text-decoration: underline;
		}
	}
}

.cue {
	color: var(--guide-muted);
	font-size: 14px;
}

.bar {
	background: var(--guide-line);
	grid-column: 2;
	height: 4px;
	margin-top: 0.45em;
	overflow: hidden;
}

.fill {
	background: var(--guide-accent);
	display: block;
	height: 100%;
	transform-origin: left;
	transition: transform 1s linear;
}

.footer {
	border-top: 2px solid var(--guide-line);
	color: var(--guide-muted);
	display: flex;
	flex-wrap: wrap;
	font-size: 14px;
	gap: 0.25em 1.5em;
	justify-content: space-between;
	padding: 0.45em 0.75em;
}

.stale {
	color: var(--guide-accent);
}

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
</style>
