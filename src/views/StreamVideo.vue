<script setup lang="ts">
import '@/styles/scene.css';
import '@/styles/status.css';
import STOPTAPE from '@/components/STOPTAPE.vue';
import StreamPlayer from '@/components/StreamPlayer.vue';
import { useStreamSource } from '@/composables/useStreamSource.ts';

const { isStreamLive } = useStreamSource();
</script>

<template>
	<div class="scene scene-dark">
		<StreamPlayer v-if="isStreamLive !== false" />
		<div v-else class="status status-fill">
			<STOPTAPE />
		</div>
	</div>
</template>
