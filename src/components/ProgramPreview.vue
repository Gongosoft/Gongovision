<script setup lang="ts">
import { formatTimestamp } from '@/utils/format.ts';
import { trickplayFrame } from '@/utils/trickplay.ts';
import { computed, ref, shallowRef, useTemplateRef, watch } from 'vue';
import { get, useElementHover, useIntervalFn, usePreferredReducedMotion, useTimeoutFn } from '@vueuse/core';
import type { Trickplay } from '@/types/program.d.ts';
import type { TrickplayFrame } from '@/utils/trickplay.ts';

/** A show's pictures in turn, which make way for frames of the video while the pointer moves across. */
const {
	path,
	trickplay = null,
	backdrops = []
} = defineProps<{
	/** of its trickplay sheets, below `programs/` in R2 */
	path: string;
	trickplay?: Trickplay | null;
	backdrops?: string[];
}>();

/** How far the pointer travels before the picture changes. A long video has more frames than pixels. */
const PIXELS_PER_STEP = 5;
const BACKDROP_MS = 6000;
/** A finger is lifted to look at the frame, so it stays for a while. */
const AFTER_TOUCH_MS = 5000;

const last = computed(() => (trickplay?.count ?? 1) - 1);
// Not the first frame, which is usually black or a logo.
const index = ref(Math.floor((trickplay?.count ?? 0) / 5));
const scrubbing = ref(false);
const wanted = computed(() => (trickplay ? trickplayFrame(path, trickplay, get(index)) : null));
const time = computed(() => formatTimestamp(get(index) * (trickplay?.interval ?? 0)));

/** The last frame whose sheet has loaded, so moving onto a new sheet doesn't flash empty. */
const shown = shallowRef<TrickplayFrame | null>(null);
const failed = ref(false);
const scrubbable = computed(() => trickplay !== null && !get(failed));

watch(
	wanted,
	async (frame) => {
		if (!frame) {
			return;
		}
		if (frame.url !== get(shown)?.url) {
			const image = new Image();
			image.src = frame.url;
			try {
				await image.decode();
			} catch {
				failed.value = get(shown) === null;
				return;
			}
			if (get(wanted)?.url !== frame.url) {
				return;
			}
		}
		shown.value = get(wanted);
	},
	{ immediate: true }
);

const frameStyle = computed(() => {
	const frame = get(shown);
	if (!frame || !trickplay) {
		return undefined;
	}
	const { width, height, columns, rows } = trickplay;
	return {
		'--ratio': width / height,
		'backgroundImage': `url("${frame.url}")`,
		'backgroundPosition': `${(frame.column / Math.max(columns - 1, 1)) * 100}% ${(frame.row / Math.max(rows - 1, 1)) * 100}%`,
		'backgroundSize': `${columns * 100}% ${rows * 100}%`
	};
});

const figure = useTemplateRef<HTMLElement>('figure');
const hovered = useElementHover(figure);
const motion = usePreferredReducedMotion();
const position = ref(0);
const backdrop = computed(() => backdrops[get(position)] ?? null);
const showsFrame = computed(() => get(frameStyle) !== undefined && (get(scrubbing) || !get(backdrop)));

const { start: stopSoon, stop: cancelStop } = useTimeoutFn(() => (scrubbing.value = false), AFTER_TOUCH_MS, {
	immediate: false
});

function startScrubbing(): void {
	cancelStop();
	scrubbing.value = true;
}

function stopScrubbing(): void {
	cancelStop();
	scrubbing.value = false;
}

function onLeave(event: PointerEvent): void {
	if (event.pointerType === 'mouse') {
		stopScrubbing();
	} else {
		stopSoon();
	}
}

function scrub(event: PointerEvent): void {
	if (!get(scrubbable)) {
		return;
	}
	const { left, width } = (event.currentTarget as HTMLElement).getBoundingClientRect();
	const steps = Math.max(Math.min(get(last), Math.floor(width / PIXELS_PER_STEP)), 1);
	const step = Math.round(((event.clientX - left) / width) * steps);
	const target = Math.round((step / steps) * get(last));
	index.value = Math.min(Math.max(target, 0), get(last));
	startScrubbing();
}

useIntervalFn(async () => {
	if (backdrops.length < 2 || get(hovered) || get(scrubbing) || get(motion) === 'reduce') {
		return;
	}
	const next = (get(position) + 1) % backdrops.length;
	const image = new Image();
	image.src = backdrops[next]!;
	try {
		await image.decode();
	} catch {
		// a broken one is skipped the next time round
	}
	position.value = next;
}, BACKDROP_MS);
</script>

<template>
	<figure ref="figure" class="preview" @pointerleave="onLeave">
		<div class="stage hue" :class="{ scrubbable }" @pointerdown="scrub" @pointermove="scrub">
			<Transition name="fade">
				<img v-if="backdrop && !showsFrame" :key="backdrop" :src="backdrop" alt="" />
			</Transition>
			<div v-if="showsFrame" class="frame" :style="frameStyle" />
			<span v-if="scrubbable && scrubbing" class="time">{{ time }}</span>
			<!-- The pointer scrubs anywhere on the picture; this shows how far along it is, and is for the keyboard. -->
			<input
				v-if="scrubbable"
				v-model.number="index"
				type="range"
				min="0"
				:max="last"
				aria-label="Look through the video"
				:aria-valuetext="time"
				:class="{ visible: scrubbing }"
				:style="{ '--at': `${(index / Math.max(last, 1)) * 100}%` }"
				@focus="startScrubbing"
				@input="startScrubbing"
				@blur="stopScrubbing" />
		</div>
	</figure>
</template>

<style scoped>
.preview {
	margin: 0;
	min-width: 0;
}

.stage {
	aspect-ratio: 16 / 9;
	background: var(--color-black);
	container-type: size;
	display: grid;
	place-items: center;
	position: relative;
	touch-action: pan-y;

	&.scrubbable {
		cursor: ew-resize;
	}

	& img {
		display: block;
		height: 100%;
		object-fit: cover;
		pointer-events: none;
		position: absolute;
		width: 100%;
	}
}

.fade-enter-active,
.fade-leave-active {
	transition: opacity 0.8s;
}

.fade-enter-from,
.fade-leave-to {
	opacity: 0;
}

/* above a picture that is still fading out */
.frame {
	position: relative;
	aspect-ratio: var(--ratio);
	background-repeat: no-repeat;
	width: min(100cqw, 100cqh * var(--ratio));
}

.time {
	background: rgb(0 0 0 / 0.8);
	/* above the bar */
	bottom: 14px;
	color: var(--color-accent);
	font: 20.48px / 1.2 var(--font-number);
	padding: 0.1em 0.4em;
	pointer-events: none;
	position: absolute;
	right: 0;
}

input {
	appearance: none;
	background: linear-gradient(to right, var(--lit) var(--at), rgb(0 0 0 / 0.7) var(--at));
	bottom: 0;
	height: 14px;
	left: 0;
	margin: 0;
	opacity: 0;
	pointer-events: none;
	position: absolute;
	transition: opacity 0.2s;
	width: 100%;

	&.visible {
		opacity: 1;
	}

	&:focus-visible {
		outline: 2px solid var(--color-accent);
	}

	&::-webkit-slider-thumb {
		appearance: none;
		background: var(--color-text);
		height: 14px;
		width: 8px;
	}

	&::-moz-range-thumb {
		background: var(--color-text);
		border: 0;
		border-radius: 0;
		height: 14px;
		width: 8px;
	}
}
</style>
