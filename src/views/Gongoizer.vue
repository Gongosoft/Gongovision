<script setup lang="ts">
import favicon from '@/assets/images/osmo/OSMOPOTENT.avif';
import GongoizerCanvas from '@/components/GongoizerCanvas.vue';
import { useHead } from '@unhead/vue';
import { DEFAULT_PRESET } from 'gongoizer';
import { useRouteQuery } from '@vueuse/router';
import { useGongoizer } from '@/composables/useGongoizer.ts';
import { computed, defineAsyncComponent, useTemplateRef } from 'vue';

const GongoizerControls = defineAsyncComponent(async () => import('@/components/GongoizerControls.vue'));

/** `?panel=false` is for embedding, like docs.gongo.tv does. Pushed, so going back shows the panel again */
const panel = useRouteQuery<string>('panel', 'true', { mode: 'push' });
const showPanel = computed(() => panel.value !== 'false');

const canvasRef = useTemplateRef<InstanceType<typeof GongoizerCanvas>>('canvas');
const canvas = computed(() => canvasRef.value?.canvas ?? null);
const gongoizer = useGongoizer({ canvas, preset: DEFAULT_PRESET, persist: showPanel.value });

useHead({
	title: 'Gongoizer',
	link: [{ key: 'favicon', rel: 'icon', href: favicon }]
});
</script>

<template>
	<div class="scene">
		<GongoizerCanvas ref="canvas" />
		<GongoizerControls v-if="showPanel" :gongoizer="gongoizer" @hide="panel = 'false'" />
	</div>
</template>

<style scoped>
.scene {
	position: fixed;
	inset: 0;
	background: #0b0900;
	overflow: hidden;

	& > :deep(canvas) {
		position: fixed;
		inset: 0;
	}
}
</style>
