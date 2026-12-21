<script setup lang="ts">
import STOPTAPE from '@/components/STOPTAPE.vue';
import SplitPane from '@/components/SplitPane.vue';
import TwitchChat from '@/components/TwitchChat.vue';
import StreamPlayer from '@/components/StreamPlayer.vue';
import SplitPaneEdges from '@/components/SplitPaneEdges.vue';
import { useStreamSource } from '@/composables/useStreamSource.ts';

const { isStreamLive } = useStreamSource();
</script>

<template>
	<SplitPane>
		<SplitPaneEdges v-if="isStreamLive === false" />
		<StreamPlayer v-if="isStreamLive !== false">
			<template #overlay>
				<SplitPaneEdges />
			</template>
		</StreamPlayer>
		<STOPTAPE v-else />
		<template #side><TwitchChat /></template>
	</SplitPane>
</template>
