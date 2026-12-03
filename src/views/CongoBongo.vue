<script setup lang="ts">
import '@/styles/scene.css';
import EmulatorJS from '@/components/EmulatorJS.vue';
import favicon from '@/assets/images/congo-bongo.avif';
import { useHead, useSeoMeta } from '@unhead/vue';

window.EJS_core = 'arcade';
window.EJS_gameName = 'Congo Bongo';
window.EJS_gameUrl = '/r2/congo.zip';

useHead({
	title: 'Congo Bongo',
	link: [{ key: 'favicon', rel: 'icon', href: favicon }]
});

useSeoMeta({
	description: 'Gongo Bongo',
	ogUrl: '/congobongo',
	publisher: 'SEGA'
});
</script>

<template>
	<div class="scene">
		<div class="aspect-fit aspect-3-4">
			<EmulatorJS />
		</div>
	</div>
</template>
