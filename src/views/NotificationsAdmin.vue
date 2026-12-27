<script setup lang="ts">
import UIInput from '@/components/ui/UIInput.vue';
import UIPanel from '@/components/ui/UIPanel.vue';
import UIButton from '@/components/ui/UIButton.vue';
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
	<UIPanel id="notifications-admin" as="form" @submit.prevent="send">
		<UIInput v-model="form.title" label="title" maxlength="100" :placeholder="defaultTitle" />
		<UIInput v-model="form.body" label="message" multiline rows="3" maxlength="500" />
		<UIButton type="submit" variant="primary" :class="{ armed }" :disabled="sending">
			{{ sending ? 'sending...' : armed ? 'go?' : errorMessage ? errorMessage : 'gong' }}
		</UIButton>
	</UIPanel>
</template>

<style scoped>
#notifications-admin {
	display: flex;
	flex-direction: column;
	gap: 0.6rem;
	left: 50%;
	padding: 1rem;
	position: fixed;
	top: 50%;
	translate: -50% -50%;
	width: min(70vw, calc(3 * var(--menu-tile-width) + 2 * var(--menu-column-gap)));
	z-index: 3;
}

.armed {
	animation: backgroundShift 90s linear infinite;
	color: var(--color-text);
	text-shadow: 0 1px 2px #000;
}
</style>
