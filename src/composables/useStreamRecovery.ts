import { toValue } from 'vue';
import { useEventListener, useTimeoutFn } from '@vueuse/core';
import type { MaybeRefOrGetter } from 'vue';
import type { LiveStreamPlayerElement } from '@/components/videojs/player.ts';

/** short, as a viewer only has a few seconds of video buffered */
export const RETRY_MS = 2000;
/** `MediaError.MEDIA_ERR_NETWORK` */
const NETWORK_ERROR = 2;

/** the parts of `<hlsjs-video>` used to restart it */
export interface RecoverableMedia extends HTMLElement {
	readonly engine?: { readonly levels: readonly unknown[]; startLoad: () => void } | null;
	readonly error: { readonly code: number } | null;
	readonly paused: boolean;
	load: () => void;
	play: () => Promise<void>;
}

/**
 * hls.js stops downloading for good after a few failed requests in a row, so start it again.
 * Runs until it works, or until the stream is known to be offline and the player is removed.
 */
export function useStreamRecovery(element: MaybeRefOrGetter<RecoverableMedia | null>): void {
	let failed: RecoverableMedia['error'] = null;

	const { start } = useTimeoutFn(
		async () => {
			const media = toValue(element);
			// anything that reloaded the player in the meantime also cleared its error
			if (!media || media.error !== failed) {
				return;
			}
			const { engine, paused } = media;
			if (engine?.levels.length) {
				// keeps what is already buffered, so a short outage may not be noticed at all
				engine.startLoad();
				return;
			}
			// the stream never loaded, or the browser is playing it without hls.js
			media.load();
			if (paused) {
				return;
			}
			try {
				await media.play();
			} catch {
				/*_*/
			}
		},
		RETRY_MS,
		{ immediate: false }
	);

	useEventListener(element, 'error', () => {
		const media = toValue(element);
		if (media?.error?.code !== NETWORK_ERROR) {
			return;
		}
		failed = media.error;
		// the buffering spinner says enough while this is being retried
		media.closest<LiveStreamPlayerElement>('gongo-player')?.store.dismissError();
		start();
	});
}
