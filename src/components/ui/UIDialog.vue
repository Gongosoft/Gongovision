<script setup lang="ts">
import UICross from '@/components/ui/UICross.vue';
import UIPanel from '@/components/ui/UIPanel.vue';
import UIButton from '@/components/ui/UIButton.vue';
import { useGrow } from '@/composables/useGrow.ts';
import { nextTick, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue';

/** A modal window. Escape, the close button and a click beside it all close it. */
const {
	origin = undefined,
	wide = false,
	full = false
} = defineProps<{
	title: string;
	/** what it grows out of and shrinks into, instead of whatever opened it */
	origin?: () => Element | null | undefined;
	wide?: boolean;
	/** fills the screen */
	full?: boolean;
}>();

const open = defineModel<boolean>('open', { default: false });
const dialog = useTemplateRef<HTMLDialogElement>('dialog');
const panel = useTemplateRef<InstanceType<typeof UIPanel>>('panel');

/** stays true while the closing animation runs, after `open` has gone false */
const shown = ref(false);
/** what was clicked to open it */
let opener: Element | null = null;

const { grow } = useGrow({
	panel,
	backdrop: dialog,
	source: () => origin?.() ?? opener,
	onDone: () => {
		if (!open.value) {
			dialog.value?.close();
			shown.value = false;
		}
	}
});

async function sync(): Promise<void> {
	if (open.value) {
		if (!shown.value) {
			opener = document.activeElement === document.body ? null : document.activeElement;
			shown.value = true;
			// so there is something to focus
			await nextTick();
		}
		if (open.value && !dialog.value?.open) {
			dialog.value?.showModal();
		}
	}
	if (shown.value) {
		grow(open.value);
	}
}

onMounted(sync);
watch(open, sync);
// closing it properly is what gives focus back to whatever opened it
onBeforeUnmount(() => dialog.value?.close());
</script>

<template>
	<dialog
		ref="dialog"
		class="ui-dialog"
		:class="{ wide, full }"
		:aria-label="title"
		@click.self="open = false"
		@cancel.prevent="open = false"
		@close="open = false">
		<UIPanel v-if="shown" ref="panel" as="div" class="window" :title="title">
			<template #actions>
				<UIButton class="close" aria-label="Close" title="Close" @click="open = false"><UICross /></UIButton>
			</template>
			<div class="content"><slot /></div>
		</UIPanel>
	</dialog>
</template>

<style scoped>
.ui-dialog {
	background: none;
	border: 0;
	box-sizing: border-box;
	margin: auto;
	max-height: 100dvh;
	max-width: 100vw;
	outline: none;
	overflow: visible;
	padding: 0.75rem;
	width: 32rem;

	&.wide {
		width: 76rem;
	}

	&.full {
		height: 100dvh;
		width: 100vw;

		& .window {
			height: 100%;
		}
	}

	&::backdrop {
		background: rgb(7 6 13 / calc(0.8 * var(--shade, 1)));
	}
}

.window {
	display: flex;
	flex-direction: column;
	max-height: calc(100dvh - 1.5rem);
}

/* the cross takes the border's colours */
.window .close {
	color: var(--lit);
	flex-shrink: 0;
	height: 30px;
	padding: 0;
	width: 30px;
}

.content {
	min-height: 0;
	overflow-y: auto;
	overscroll-behavior: contain;
	scrollbar-color: var(--color-border-light) transparent;
}
</style>
