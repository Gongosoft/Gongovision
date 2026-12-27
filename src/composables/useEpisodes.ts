import { computed } from 'vue';
import { get } from '@vueuse/core';
import { sharedResource } from '@/composables/sharedResource.ts';
import type { Ref } from 'vue';
import type { Episode } from '@/types/program.d.ts';
import type { SharedResource } from '@/composables/sharedResource.ts';

/** slug -> its episode list, fetched once a session */
const lists = new Map<string, SharedResource<Episode[] | null>>();

interface UseEpisodesReturn {
	episodes: Ref<Episode[]>;
	loading: Ref<boolean>;
	failed: Ref<boolean>;
	retry: () => void;
}

/** A series' episodes; `slug` is null for anything that has none. */
export function useEpisodes(slug: Ref<string | null>): UseEpisodesReturn {
	const request = computed(() => {
		const current = get(slug);
		if (current === null) {
			return null;
		}
		const list = lists.get(current) ?? sharedResource<Episode[]>(`/programs/episodes/${current}`);
		lists.set(current, list);
		return list.use();
	});

	return {
		episodes: computed(() => get(get(request)?.data) ?? []),
		loading: computed(() => (get(get(request)?.isFetching) ?? false) && !get(get(request)?.data)),
		failed: computed(() => Boolean(get(get(request)?.error))),
		retry: (): void => void get(request)?.execute()
	};
}
