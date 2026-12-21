import { computed } from 'vue';
import { get, useIntervalFn, useTimestamp } from '@vueuse/core';
import { useStreamSource } from '@/composables/useStreamSource.ts';
import type { ComputedRef } from 'vue';

interface UseStreamInfoReturn {
	uptime: ComputedRef<string | null>;
}

export function useStreamInfo(): UseStreamInfoReturn {
	const { owncastStatus } = useStreamSource();

	const now = useTimestamp({
		scheduler: (update) => useIntervalFn(update, 1000)
	});

	const uptime = computed(() => {
		const start = get(owncastStatus)?.lastConnectTime;
		if (!start) {
			return null;
		}
		const elapsed = Math.max(0, get(now) - Date.parse(start));
		const h = Math.floor(elapsed / 3_600_000);
		const m = Math.floor((elapsed % 3_600_000) / 60_000);
		const s = Math.floor((elapsed % 60_000) / 1000);
		return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
	});

	return { uptime };
}
