// https://github.com/owncast/owncast/blob/develop/web/components/video/viewer-ping.ts
import { toValue } from 'vue';
import { useEventListener, useFetch, useIntervalFn } from '@vueuse/core';
import type { MaybeRefOrGetter } from 'vue';

const PING_INTERVAL_MS = 4000;

export function useWatchingStream(element: MaybeRefOrGetter<HTMLElement | null>): void {
	const { execute } = useFetch(`${OWNCAST.HOST}/api/ping`, { immediate: false });

	const { pause, resume } = useIntervalFn(
		() => {
			if (toValue(element)?.isConnected) {
				void execute();
			}
		},
		PING_INTERVAL_MS,
		{
			immediate: false,
			immediateCallback: true
		}
	);

	useEventListener(element, 'playing', resume);

	useEventListener(element, ['pause', 'ended', 'emptied'], pause);
}
