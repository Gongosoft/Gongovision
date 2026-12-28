<script setup lang="ts">
import UIButton from '@/components/ui/UIButton.vue';
import { useScroll } from '@vueuse/core';
import { formatTimestamp } from '@/utils/format.ts';
import { computed, useTemplateRef, watch } from 'vue';
import type { ChatLine } from '@/types/chat.d.ts';

const { lines } = defineProps<{ lines: ChatLine[] }>();

const log = useTemplateRef<HTMLElement>('log');
const { y, arrivedState } = useScroll(log, { offset: { bottom: 32 } });
const pinned = computed(() => arrivedState.bottom);

function scrollToBottom(): void {
	y.value = log.value?.scrollHeight ?? 0;
}

watch(
	() => lines.at(-1)?.id,
	() => {
		if (pinned.value) {
			scrollToBottom();
		}
	},
	{ flush: 'post' }
);
</script>

<template>
	<div class="chat-replay">
		<ol ref="log" class="chat-log" aria-live="off">
			<li
				v-for="line in lines"
				:key="line.id"
				class="chat-line"
				:class="{ 'chat-action': line.action, 'chat-notice': line.notice }"
				:style="{ '--user-color': line.color }">
				<span class="chat-time">{{ formatTimestamp(line.offset) }}</span>
				<img
					v-for="badge in line.badges"
					:key="badge.url"
					class="chat-badge"
					:src="badge.url"
					:alt="badge.title"
					:title="badge.title"
					decoding="async" />
				<a class="chat-name" :href="line.profileURL" target="_blank" rel="noreferrer">
					{{ line.name }}
				</a>
				<span class="chat-sep">
					{{ line.action || line.notice ? ' ' : ': ' }}
				</span>
				<span class="chat-body">
					<template v-for="(part, index) in line.parts" :key="index">
						<span
							v-if="part.type === 'emote' && (part.overlays || part.style)"
							class="chat-emote-stack"
							:style="part.style">
							<img
								:src="part.url"
								:alt="part.name"
								:title="part.name"
								:style="part.imgStyle"
								class="chat-emote"
								loading="lazy"
								decoding="async"
								@load="pinned && scrollToBottom()" />
							<img
								v-for="overlay in part.overlays"
								:key="overlay.url"
								:src="overlay.url"
								:alt="overlay.name"
								class="chat-emote chat-emote-overlay"
								loading="lazy"
								decoding="async" />
						</span>
						<img
							v-else-if="part.type === 'emote'"
							:src="part.url"
							:alt="part.name"
							:title="part.name"
							:style="part.imgStyle"
							class="chat-emote"
							loading="lazy"
							decoding="async"
							@load="pinned && scrollToBottom()" />
						<a
							v-else-if="part.type === 'link' || part.type === 'mention'"
							:class="`chat-${part.type}`"
							:href="part.href"
							:rel="part.type === 'link' ? 'noreferrer nofollow' : 'noreferrer'"
							target="_blank"
							>{{ part.text }}</a
						>
						<template v-else>{{ part.text }}</template>
					</template>
				</span>
			</li>
		</ol>
		<UIButton v-if="!pinned" class="chat-resume" @click="scrollToBottom"> Chat Paused Due to Scroll </UIButton>
	</div>
</template>

<style scoped>
.chat-replay {
	background: var(--color-surface);
	color: var(--color-text);
	font-family: 'Inter';
	height: 100%;
	position: relative;

	& .chat-log {
		box-sizing: border-box;
		height: 100%;
		list-style: none;
		margin: 0;
		overflow-y: auto;
		overflow-wrap: anywhere;
		padding: 0 0 0.5rem;
	}

	& .chat-line {
		font-size: 0.8125rem;
		line-height: 1.4rem;
		padding: 0.3125rem 1.25rem 0.3125rem 0.625rem;

		&:nth-of-type(odd) {
			background-color: var(--color-surface);
		}

		&:nth-of-type(even) {
			background-color: var(--color-surface-alt);
		}

		&.chat-notice {
			background-color: var(--color-hover);
			border-left: 4px solid var(--color-primary);
			padding-left: calc(0.625rem - 4px);
		}

		&.chat-action .chat-body {
			color: var(--user-color);
		}
	}

	& .chat-time {
		color: var(--color-text-muted);
		font-size: 0.75rem;
		font-variant-numeric: tabular-nums;
		margin-right: 0.3125rem;
	}

	& .chat-badge {
		border-radius: 2px;
		height: 1.125rem;
		margin: -0.125rem 0.1875rem 0 0;
		vertical-align: middle;
		width: 1.125rem;
	}

	& .chat-name {
		color: var(--user-color);
		font-weight: 700;
		text-decoration: none;

		&:hover {
			text-decoration: underline;
		}
	}

	& .chat-sep {
		white-space: pre-wrap;
	}

	& .chat-emote {
		height: 1.75rem;
		margin: -0.3125rem 0;
		vertical-align: middle;
	}

	/* zero-width emotes share a grid cell with the emote they stack on, so they never take up space */
	& .chat-emote-stack {
		display: inline-grid;
		margin: -0.3125rem 0;
		overflow: clip;
		place-items: center;
		vertical-align: middle;

		& > * {
			grid-area: 1 / 1;
		}

		& .chat-emote {
			margin: 0;
		}
	}

	& .chat-emote-overlay {
		pointer-events: none;
	}

	& .chat-link,
	& .chat-mention {
		text-decoration: none;
	}

	& .chat-mention {
		color: inherit;
		font-weight: 700;
		text-decoration: none;

		&:hover {
			text-decoration: underline;
		}
	}

	& .chat-link {
		color: var(--color-primary);
		text-decoration: none;

		&:hover {
			text-decoration: underline;
		}
	}

	& .chat-resume {
		bottom: 0.75rem;
		left: 50%;
		position: absolute;
		transform: translateX(-50%);
		white-space: nowrap;
	}
}
</style>
