import { buildGuide } from '@/lib/schedule/timeline.ts';
import { computed, ref, shallowRef, toValue, watch } from 'vue';
import { get, useDocumentVisibility, useIntervalFn, useTemporalNow } from '@vueuse/core';
import type { GuideRow } from '@/lib/schedule/timeline.ts';
import type { ScheduleResponse } from '@/types/schedule.d.ts';
import type { ComputedRef, MaybeRefOrGetter, Ref } from 'vue';

const POLL_MS = 30_000;
const TICK_MS = 1000;
/** hls.js latency above this is treated as a bad reading */
const MAX_LATENCY_MS = 100_000;

/** the parts of `<hlsjs-video>` used to measure how far behind live the viewer is */
export interface LatencySource extends HTMLElement {
	readonly engine?: { readonly latency: number } | null;
	readonly currentTime?: number;
	readonly seekable?: TimeRanges;
}

interface UseScheduleOptions {
	/** the stream's media element */
	media: MaybeRefOrGetter<LatencySource | null>;
	/** whether the guide is showing; it refreshes on open and ticks every second while open */
	open: Ref<boolean>;
}

interface UseScheduleReturn {
	/** false while off air (or before the first answer), which hides the Guide button */
	available: ComputedRef<boolean>;
	stale: ComputedRef<boolean>;
	rows: ComputedRef<GuideRow[]>;
	/** the time where the viewer is, corrected by the server's clock */
	clock: ComputedRef<Temporal.ZonedDateTime>;
	refresh: () => Promise<void>;
}

/** seconds behind live, from hls.js or else from the end of the seekable range */
function latencyOf(media: LatencySource | null): number {
	if (!media) {
		return 0;
	}
	const fromEngine = (media.engine?.latency ?? 0) * 1000;
	if (fromEngine > 0 && fromEngine < MAX_LATENCY_MS) {
		return fromEngine;
	}
	const { seekable, currentTime } = media;
	if (seekable && seekable.length > 0 && typeof currentTime === 'number') {
		const behind = (seekable.end(seekable.length - 1) - currentTime) * 1000;
		if (behind > 0 && behind < MAX_LATENCY_MS) {
			return behind;
		}
	}
	return 0;
}

export function useSchedule({ media, open }: UseScheduleOptions): UseScheduleReturn {
	const response = shallowRef<ScheduleResponse | null>(null);
	/** server clock minus local clock */
	const offset = ref(0);
	const latency = ref(0);
	let loading: Promise<void> | null = null;

	async function load(): Promise<void> {
		try {
			// skip the browser's copy so Date and Age describe this answer; Cloudflare still caches it for 10 s
			const res = await fetch('/stream/schedule', { cache: 'no-store' });
			if (!res.ok) {
				return;
			}
			const received = Date.now();
			const date = Date.parse(res.headers.get('Date') ?? '');
			if (Number.isFinite(date)) {
				offset.value = date + (Number(res.headers.get('Age')) || 0) * 1000 - received;
			}
			response.value = await res.json<ScheduleResponse>();
		} catch {
			/*_*/
		}
	}

	/** one request at a time; a second caller shares the one in flight */
	async function refresh(): Promise<void> {
		if (loading) {
			return loading;
		}
		loading = load();
		try {
			await loading;
		} finally {
			loading = null;
		}
	}

	const visibility = useDocumentVisibility();
	const poll = useIntervalFn(refresh, POLL_MS, { immediate: false });
	const {
		now,
		pause: stopClock,
		resume: startClock
	} = useTemporalNow({
		timezone: Temporal.Now.timeZoneId(),
		scheduler: (update) =>
			useIntervalFn(
				() => {
					update();
					latency.value = latencyOf(toValue(media));
				},
				TICK_MS,
				{ immediate: false, immediateCallback: true }
			)
	});

	watch(
		visibility,
		(state) => {
			if (state === 'visible') {
				void refresh();
				poll.resume();
			} else {
				poll.pause();
			}
		},
		{ immediate: true }
	);

	watch(
		open,
		(isOpen) => {
			if (isOpen) {
				startClock();
				void refresh();
			} else {
				stopClock();
			}
		},
		{ immediate: true }
	);

	const clock = computed(() => get(now).add({ milliseconds: Math.round(get(offset)) }));
	const viewerTime = computed(() => get(clock).epochMilliseconds - get(latency));

	const available = computed(() => {
		const state = get(response)?.feed.state;
		return state !== undefined && state !== 'off_air';
	});

	const stale = computed(() => get(response)?.feed.state === 'stale');

	const rows = computed(() => {
		const current = get(response);
		return current && get(available) ? buildGuide(current, get(viewerTime)) : [];
	});

	return { available, stale, rows, clock, refresh };
}
