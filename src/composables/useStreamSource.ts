import { computed, ref } from 'vue';
import { get, useIntervalFn } from '@vueuse/core';
import type { ComputedRef, Ref } from 'vue';
import type { OwncastStatus } from '@/types/owncast.d.ts';

/** consecutive failed Owncast polls before it is treated as offline */
const OWNCAST_MAX_FAILURES = 3;

const owncastStatus = ref<OwncastStatus | null>(null);
const owncastUnreachable = ref(false);
let owncastFailures = 0;

/** `?live` on the dev server: show the player whether or not the stream is, to work on what's in it */
const pretendLive = import.meta.env.DEV && new URLSearchParams(location.search).has('live');

/** null until Owncast first answers */
const isStreamLive = computed<boolean | null>(() => {
	if (pretendLive) {
		return true;
	}
	if (get(owncastUnreachable)) {
		return false;
	}
	return get(owncastStatus)?.online ?? null;
});

function owncastFailed(): void {
	owncastFailures++;
	if (owncastFailures >= OWNCAST_MAX_FAILURES) {
		owncastStatus.value = null;
		owncastUnreachable.value = true;
	}
}

useIntervalFn(
	async () => {
		try {
			const res = await fetch(`${OWNCAST.HOST}/api/status`);
			if (!res.ok) {
				owncastFailed();
				return;
			}
			owncastStatus.value = await res.json();
			owncastUnreachable.value = false;
			owncastFailures = 0;
		} catch {
			owncastFailed();
		}
	},
	15_000,
	{ immediate: true, immediateCallback: true }
);

const src = `${OWNCAST.HOST}/hls/stream.m3u8`;

interface UseStreamSourceReturn {
	isStreamLive: ComputedRef<boolean | null>;
	owncastStatus: Ref<OwncastStatus | null>;
	/** HLS URL of the stream */
	src: string;
	refresh: () => void;
}

export function useStreamSource(): UseStreamSourceReturn {
	return {
		isStreamLive,
		owncastStatus,
		src,
		refresh: () => location.reload()
	};
}
