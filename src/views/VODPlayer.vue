<script setup lang="ts">
import '@/styles/scene.css';
import '@/styles/status.css';
import '@videojs/html/video/skin';
import '@videojs/html/video/player';
import SplitPane from '@/components/SplitPane.vue';
import UIButton from '@/components/ui/UIButton.vue';
import UIStatus from '@/components/ui/UIStatus.vue';
import ChatReplay from '@/components/ChatReplay.vue';
import SplitPaneEdges from '@/components/SplitPaneEdges.vue';
import fallbackThumb from '@/assets/images/thumbnails/fallback.avif';
import { useHead } from '@unhead/vue';
import { useRoute, useRouter } from 'vue-router';
import { useVODs } from '@/composables/useVODs.ts';
import { useChatReplay } from '@/composables/useChatReplay.ts';
import { computed, ref, useTemplateRef, watchEffect } from 'vue';
import { useMediaSession } from '@/composables/useMediaSession.ts';
import { formatTimestamp, parseTimestamp } from '@/utils/format.ts';
import { get, useMediaControls, watchThrottled, whenever } from '@vueuse/core';

const { vods, loading } = useVODs();
const route = useRoute();
const router = useRouter();
const error = ref<string | null>(null);
const basename = computed(() => String(route.params.title));
const vod = computed(() => get(vods).find((v) => v.name === get(basename)));
const video = useTemplateRef<HTMLVideoElement>('video');

const startAt = parseTimestamp(typeof route.query.t === 'string' ? route.query.t : undefined);
const { currentTime, duration } = useMediaControls(video);

const chatURL = computed(() => {
	const current = get(vod);
	return current ? `/b2/twitch_vods/chat/${encodeURIComponent(`${current.name}.chat.json`)}` : null;
});

// Served from D1 as WebVTT; Video.js's media-time-slider-chapters renders one tick per cue.
const chaptersURL = computed(() => `/vods/chapters/${encodeURIComponent(get(basename))}`);

const { available: hasChat, visible: chatLines } = useChatReplay(chatURL, currentTime);

whenever(
	duration,
	(length) => {
		if (startAt > 0 && startAt < length) {
			currentTime.value = startAt;
		}
	},
	{ once: true }
);

watchThrottled(
	currentTime,
	(seconds) => {
		if (route.name !== 'VOD Player') {
			return;
		}
		const time = seconds >= 1 ? formatTimestamp(seconds, 'labeled') : undefined;
		if (time !== route.query.t) {
			router.replace({ query: { ...route.query, t: time } });
		}
	},
	{ throttle: 1000 }
);

watchEffect(() => {
	const current = get(vod);
	if (get(loading)) {
		error.value = null;
	} else if (!current) {
		error.value = `VOD not found: ${get(basename)}`;
	} else if (!current.available) {
		// Known, so it can be linked to, but the file is not in the bucket yet.
		error.value = `${current.name} hasn't been uploaded to the archive yet.`;
	} else {
		error.value = null;
	}
});

const title = computed(() => get(vod)?.title ?? get(basename).replace(/^\[[^\]]*\]\s*/, ''));

const metadata = computed<MediaMetadataInit | null>(() => {
	const current = get(vod);
	if (!current) {
		return null;
	}
	return {
		title: get(title),
		artist: 'GreatSphynx',
		album: 'gongo VODs',
		artwork: current.thumbnail ? [{ src: current.thumbnail }] : [{ src: fallbackThumb }]
	};
});

useHead({ title });
useMediaSession(metadata);
</script>

<template>
	<div class="scene scene-dark">
		<div v-if="loading" class="status">loading VOD...</div>
		<UIStatus v-else-if="error || !vod?.url" error :message="error || 'VOD not found'">
			<UIButton to="/vods">back to VODs</UIButton>
		</UIStatus>
		<SplitPane v-else id="vod" :collapsed="!hasChat">
			<video-player>
				<video-skin>
					<video ref="video" :src="vod.url" :poster="vod.thumbnail || undefined" autoplay playsinline>
						<track v-if="vod.programs.length > 0" kind="chapters" :src="chaptersURL" default />
					</video>
				</video-skin>
			</video-player>
			<SplitPaneEdges />
			<template #side><ChatReplay :lines="chatLines" /></template>
		</SplitPane>
	</div>
</template>

<style scoped>
#vod {
	background: var(--color-black);
	width: 100%;
	height: 100%;

	& video-player {
		display: block;
		flex: 1;
		min-height: 0;
		width: 100%;
		height: 100%;

		& video-skin {
			display: block;
			width: 100%;
			height: 100%;
		}
	}
}
</style>
