<script setup lang="ts">
import '@videojs/html/media/hlsjs-video';
import AFK from '@/components/AFK.vue';
import TVGuide from '@/components/TVGuide.vue';
import VideoJS from '@/components/VideoJS.vue';
import { useHead, useSeoMeta } from '@unhead/vue';
import { useSchedule } from '@/composables/useSchedule.ts';
import { computed, ref, useTemplateRef, watch } from 'vue';
import { useStreamInfo } from '@/composables/useStreamInfo.ts';
import { useClipRecorder } from '@/composables/useClipRecorder.ts';
import { useMediaSession } from '@/composables/useMediaSession.ts';
import { useStreamSource } from '@/composables/useStreamSource.ts';
import { useStreamRecovery } from '@/composables/useStreamRecovery.ts';
import { useWatchingStream } from '@/composables/useWatchingStream.ts';
import { usePlaybackMetrics } from '@/composables/usePlaybackMetrics.ts';
import { SLEEP_TIMERS, useSleepTimer } from '@/composables/useSleepTimer.ts';
import { get, useDateFormat, useEventListener, useIntervalFn, useLocalStorage, useTimestamp } from '@vueuse/core';

const LOW_LATENCY = {
	lowLatencyMode: true,
	liveSyncDurationCount: 2,
	liveMaxLatencyDurationCount: 6,
	maxLiveSyncPlaybackRate: 1.1
};

const stream = useTemplateRef<HTMLVideoElement>('stream');
const sleepGroup = useTemplateRef<HTMLElement>('sleepGroup');

const sleeping = ref(false);
const guideOpen = ref(false);
const lowLatency = useLocalStorage('stream:lowLatency', true);
const { src } = useStreamSource();
const { uptime } = useStreamInfo();
const { sessionID } = usePlaybackMetrics(stream);
const clipRecorder = useClipRecorder();
const clipLabel = computed(() => (get(clipRecorder.saving) ? 'Saving clip...' : 'Clip'));

useWatchingStream(stream);
useStreamRecovery(stream);

const guide = useSchedule({ media: stream, open: guideOpen });

watch(guide.available, (available) => {
	if (!available) {
		guideOpen.value = false;
	}
});

function isTyping(target: EventTarget | null): boolean {
	return target instanceof HTMLElement && (target.isContentEditable || target.matches('input, textarea, select'));
}

// G toggles the guide; inside the guide its own handler takes the key
useEventListener(window, 'keydown', (event: KeyboardEvent) => {
	if (event.key.toLowerCase() !== 'g' || event.ctrlKey || event.metaKey || event.altKey || event.repeat) {
		return;
	}
	if (isTyping(event.target) || !get(guide.available)) {
		return;
	}
	event.preventDefault();
	guideOpen.value = !get(guideOpen);
});

const {
	value: sleepValue,
	label: sleepLabel,
	select: selectSleep
} = useSleepTimer(stream, () => {
	sleeping.value = true;
});

function wake(): void {
	sleeping.value = false;
}

const title = computed(() => get(uptime));

const thumbnail = useTimestamp({
	scheduler: (update) => useIntervalFn(update, 20_000)
});

const poster = computed(() => `${OWNCAST.HOST}/thumbnail.jpg?${get(thumbnail)}=`);

const metadata = computed<MediaMetadataInit>(() => ({
	title: get(title) ?? '',
	artist: 'GreatSphynx',
	album: 'gongo',
	artwork: [{ src: get(poster) }]
}));

useHead({
	title,
	link: [{ key: 'favicon', rel: 'icon', href: `${OWNCAST.HOST}/favicon.ico` }]
});
useMediaSession(metadata);
useSeoMeta({
	ogType: 'video.other',
	ogImage: poster,
	ogImageType: 'image/jpeg',
	ogImageWidth: '1920',
	ogImageHeight: '1080'
});

const source = computed(() => ({
	src,
	engine: {
		hlsJs: {
			enableWorker: true,
			startLevel: -1,
			fLoader: clipRecorder.fLoader,
			...(get(lowLatency) ? LOW_LATENCY : { lowLatencyMode: false }),
			cmcd: { sessionId: sessionID }
		}
	}
}));

// a new source or element restarts the engine's timeline, so older segments no longer line up
watch([source, stream], () => clipRecorder.clear());

const autoplayed = new WeakSet<Element>();

useEventListener(stream, 'canplay', async () => {
	const video = get(stream);
	if (!video || autoplayed.has(video)) {
		return;
	}
	autoplayed.add(video);
	try {
		await video.play();
	} catch {
		/*_*/
	}
});

useEventListener(stream, 'error', (e) => console.error('video.js', e.message));

async function saveClip(): Promise<void> {
	const video = get(stream);
	if (!video) {
		return;
	}
	const stamp = get(useDateFormat(new Date(), 'YYYY-MM-DD-HH-mm-ss'));
	try {
		await clipRecorder.save(video.currentTime, `gongo-${stamp}`);
	} catch (error) {
		console.error('clip', error);
	}
}

function setLowLatency(event: CustomEvent<{ checked: boolean }>): void {
	lowLatency.value = event.detail.checked;
}

useEventListener(sleepGroup, 'value-change', (event: CustomEvent<{ value: string }>) => {
	selectSleep(event.detail.value);
});
</script>

<template>
	<VideoJS :show-playback-rate="false" :uptime="uptime" @click="wake">
		<template #media>
			<hlsjs-video v-if="!sleeping" :source.prop="source" stream-type="live" ref="stream" playsinline />
		</template>
		<template #overlay>
			<slot name="overlay"></slot>
			<AFK :effects="{ omoLurk: false }" contained />
			<TVGuide
				v-model:open="guideOpen"
				:rows="guide.rows.value"
				:clock="guide.clock.value"
				:stale="guide.stale.value" />
		</template>
		<template #controls>
			<button
				id="clip-trigger"
				type="button"
				class="media-button"
				:aria-disabled="clipRecorder.saving.value"
				:aria-label="clipLabel"
				@click="saveClip">
				<media-icon
					:name="clipRecorder.saving.value ? 'spinner' : 'clip'"
					class="media-button-icon"></media-icon>
			</button>
			<media-tooltip
				trigger="clip-trigger"
				side="top"
				class="media-popup media-popup-safe-area media-popup-transition media-popup-surface media-tooltip">
				{{ clipLabel }}
			</media-tooltip>
			<button
				v-if="guide.available.value"
				id="guide-trigger"
				type="button"
				class="media-button"
				aria-keyshortcuts="G"
				aria-label="TV guide"
				data-guide-button
				:aria-expanded="guideOpen"
				@click="guideOpen = !guideOpen">
				<media-icon name="guide" class="media-button-icon"></media-icon>
			</button>
			<media-tooltip
				v-if="guide.available.value"
				trigger="guide-trigger"
				side="top"
				class="media-popup media-popup-safe-area media-popup-transition media-popup-surface media-tooltip">
				TV Guide
				<media-tooltip-shortcut class="media-tooltip-shortcut">G</media-tooltip-shortcut>
			</media-tooltip>
		</template>
		<template #poster>
			<img class="media-poster-image" :src="poster" />
		</template>
		<template #settings>
			<media-menu-checkbox-item
				:checked.prop="lowLatency"
				class="media-menu-radio-item"
				@checked-change="setLowLatency">
				<media-icon name="speed" class="media-menu-radio-item-icon"></media-icon>
				<span>Low Latency</span>
				<media-menu-item-indicator force-mount class="media-menu-item-indicator">
					<media-icon name="check" class="media-menu-radio-item-icon"></media-icon>
				</media-menu-item-indicator>
			</media-menu-checkbox-item>
			<media-menu-item commandfor="settings-sleep-content" class="media-menu-trigger-item">
				<media-icon name="sleep" class="media-menu-trigger-item-icon"></media-icon>
				Sleep Timer
				<span class="media-menu-hint">
					<span class="media-menu-hint-label">{{ sleepLabel }}</span>
					<media-icon name="chevron" class="media-menu-forward-chevron"></media-icon>
				</span>
			</media-menu-item>
		</template>
		<template #settings-menu>
			<media-menu-content id="settings-sleep-content" class="media-menu-content">
				<media-menu-item class="media-menu-back-item">
					<media-icon name="chevron" class="media-menu-back-chevron"></media-icon>
					Sleep Timer
				</media-menu-item>
				<media-menu-separator class="media-menu-separator"></media-menu-separator>
				<media-menu-radio-group ref="sleepGroup" :value="sleepValue" class="media-menu-radio-group">
					<media-menu-radio-item
						v-for="option in SLEEP_TIMERS"
						:key="option.value"
						:value="option.value"
						class="media-menu-radio-item">
						<span data-part="label">{{ option.label }}</span>
						<media-menu-item-indicator force-mount class="media-menu-item-indicator">
							<media-icon name="check" class="media-menu-radio-item-icon"></media-icon>
						</media-menu-item-indicator>
					</media-menu-radio-item>
				</media-menu-radio-group>
			</media-menu-content>
		</template>
	</VideoJS>
</template>
