<script setup lang="ts">
import '@/components/videojs/styles/audio/base.css';
import { useHead } from '@unhead/vue';
import { reactive, ref, watch } from 'vue';
import { useDiamondHeader } from '@/composables/useDiamondHeader.ts';
import type { NotificationSendRequest, NotificationSendResult } from '@/types/notification.d.ts';

const defaultTitle = LIVE_NOTIFICATION.title;

useHead({ title: 'Call of the Gongo' });
useDiamondHeader().claim('NOTIFY');

const form = reactive<Required<NotificationSendRequest>>({ title: '', body: '' });
const armed = ref(false);
const sending = ref(false);
const errorMessage = ref<string | null>(null);

watch(form, () => (armed.value = false));

async function send(): Promise<void> {
	armed.value = !armed.value;
	if (armed.value) {
		return;
	}
	sending.value = true;
	errorMessage.value = null;
	try {
		const response = await fetch('/notification/send', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify(form)
		});
		const { ok, message } = (await response.json()) as NotificationSendResult;
		errorMessage.value = ok ? null : message;
	} catch (error) {
		errorMessage.value = error instanceof Error ? error.message : 'send failed';
	} finally {
		sending.value = false;
	}
}
</script>

<template>
	<form id="notifications-admin" class="media-skin" data-theme="default" @submit.prevent="send">
		<input v-model="form.title" maxlength="100" aria-label="title" :placeholder="defaultTitle" />
		<textarea v-model="form.body" rows="3" maxlength="500" aria-label="message" />
		<button :class="{ armed }" :disabled="sending">
			{{ sending ? 'sending...' : armed ? 'go?' : errorMessage ? errorMessage : 'gong' }}
		</button>
	</form>
</template>

<style scoped>
#notifications-admin {
	color: var(--media-controls-foreground);
	display: flex;
	flex-direction: column;
	font-size: 14px;
	gap: calc(var(--menu-row-gap) * 0.5);
	left: 50%;
	position: fixed;
	top: 50%;
	translate: -50% -50%;
	width: min(70vw, calc(3 * var(--menu-tile-width) + 2 * var(--menu-column-gap)));
	z-index: 3;

	& input,
	& textarea,
	& button {
		backdrop-filter: var(--media-backdrop-filter-surface);
		background: var(--media-controls);
		border-radius: calc(var(--media-control-size) / 2);
		box-shadow:
			0 0 0 1px var(--media-surface-border, var(--media-border)),
			var(--media-shadow-surface);
		font: inherit;
		color: inherit;
		min-height: var(--media-control-size);
		outline: 2px solid transparent;
		outline-offset: -2px;
		padding: calc(var(--media-spacing) * 2) calc(var(--media-spacing) * 4);
		resize: none;
		transition-duration: var(--media-duration);
		transition-property: background-color, outline-offset, scale;

		&::placeholder {
			color: var(--media-muted-foreground);
		}

		&:focus-visible {
			outline-color: var(--media-ring);
			outline-offset: 2px;
		}
	}

	& button {
		cursor: pointer;
		letter-spacing: 1px;

		&:hover {
			background: var(--media-accent);
		}

		&:active {
			scale: 0.97;
		}

		&:disabled {
			cursor: not-allowed;
			opacity: 0.5;
		}

		&.armed {
			animation: backgroundShift 90s linear infinite;
			text-shadow: 0 1px 2px #000;
		}
	}
}
</style>
