<script setup lang="ts">
import Background from '@/components/Background.vue';
import ShaderText from '@/components/ShaderText.vue';
import { computed, useTemplateRef } from 'vue';
import { get, useElementSize } from '@vueuse/core';
import { useStreamSource } from '@/composables/useStreamSource.ts';

const { refresh } = useStreamSource();

const root = useTemplateRef<HTMLElement>('root');
const { width } = useElementSize(root);

/**
 * VCR OSD is only crisp at whole multiples of 10.24px: the biggest that fits OFFLINE (7 glyphs of 0.6em, plus
 * ShaderText's 32px padding) in 80% of the width, between 30.72px and 122.88px
 */
const fontSize = computed(() => {
	const steps = Math.floor((get(width) * 0.8 - 32) / (7 * 0.6) / 10.24);
	return Math.min(12, Math.max(3, steps)) * 10.24;
});
</script>

<template>
	<div id="STOPTAPE" ref="root" title="Offline" @click="refresh">
		<Background contained />
		<ShaderText
			v-if="width"
			text="OFFLINE"
			effect="liquid"
			font-family="VCR OSD"
			:font-size="fontSize"
			:outline="3"
			:uniforms="{ uSpeed: 0.16, uVolatility: 0.02 }" />
	</div>
</template>

<style scoped>
#STOPTAPE {
	cursor: pointer;
	flex: 1;
	min-height: 0;
	overflow: hidden;
	position: relative;
	width: 100%;

	& canvas {
		inset: 0;
		margin: auto;
		position: absolute;
		z-index: 1;
	}
}
</style>
