import { nextTick, watch } from 'vue';
import { get, whenever } from '@vueuse/core';
import { onBeforeRouteLeave, useRoute } from 'vue-router';
import type { Ref } from 'vue';

/** history position -> where that entry's page was scrolled to */
const remembered = new Map<number, { fullPath: string; top: number }>();

const historyPosition = (): number => (window.history.state?.position as number | undefined) ?? -1;

/**
 * Keep a scroll container's position for when Back returns to it.
 *
 * The browser and vue-router only restore the window's scroll, and these pages scroll an element.
 * `ready` says when the content is tall enough to scroll again.
 */
export function useScrollMemory(element: Readonly<Ref<HTMLElement | null>>, ready: Ref<boolean>): void {
	const route = useRoute();
	const { path } = route;
	let position = historyPosition();
	let { fullPath } = route;

	watch(
		() => route.fullPath,
		(next) => {
			// Also fires on the way out, when the entry is already another page's.
			if (route.path === path) {
				position = historyPosition();
				fullPath = next;
			}
		}
	);

	onBeforeRouteLeave(() => {
		remembered.set(position, { fullPath, top: get(element)?.scrollTop ?? 0 });
	});

	const saved = remembered.get(position);
	if (saved?.fullPath !== fullPath) {
		return;
	}
	whenever(
		ready,
		async () => {
			await nextTick();
			get(element)?.scrollTo({ top: saved.top, behavior: 'instant' });
		},
		{ immediate: true, once: true, flush: 'post' }
	);
}
