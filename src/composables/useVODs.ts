import { computed } from 'vue';
import { get } from '@vueuse/core';
import { matchThumbnails } from '@/lib/vods/thumbnails.ts';
import { sharedResource } from '@/composables/sharedResource.ts';
import type { Ref } from 'vue';
import type { VOD } from '@/types/vod.d.ts';

const thumbnails: Record<string, string> = Object.fromEntries(
	Object.entries(
		import.meta.glob<string>('@/assets/images/thumbnails/*.avif', {
			eager: true,
			import: 'default',
			query: '?no-inline'
		})
	).map(([key, url]) => [
		key
			.split('/')
			.pop()!
			.replace(/\.[^.]+$/, ''),
		url
	])
);

const list = sharedResource<VOD[]>('/vods/list');

/** Warm the list from another route, so navigating to /vods is instant. */
export const prefetchVODs = list.prefetch;

interface UseVODsReturn {
	/** every listed VOD, newest first, including scanned ones that are not uploaded yet */
	vods: Ref<VOD[]>;
	/** bytes of the playable VODs */
	totalSize: Ref<number>;
	loading: Ref<boolean>;
	errorMessage: Ref<string | null>;
	refresh: () => Promise<void>;
}

export function useVODs(): UseVODsReturn {
	const { data, error, isFetching, execute } = list.use();

	return {
		vods: computed(() => {
			const rows = get(data) ?? [];
			const matched = matchThumbnails(
				rows.map((vod) => vod.name),
				Object.keys(thumbnails)
			);
			return rows.map((vod) =>
				Object.assign(vod, { thumbnail: thumbnails[matched.get(vod.name) ?? ''] ?? null })
			);
		}),
		totalSize: computed(() => {
			let total = 0;
			for (const vod of get(data) ?? []) {
				if (vod.available) {
					total += vod.size;
				}
			}
			return total;
		}),
		// `isFetching` stays true through a manual refresh, which should not blank the grid.
		loading: computed(() => get(isFetching) && !get(data)),
		errorMessage: computed(() => (get(error) ? String(get(error)) : null)),
		refresh: execute
	};
}
