import { computed } from 'vue';
import { get } from '@vueuse/core';
import { sharedResource } from '@/composables/sharedResource.ts';
import type { Ref } from 'vue';
import type { Clip } from '@/types/vod.d.ts';

const list = sharedResource<Clip[]>('/clips/list');

/** Warm the clip list from another route, so navigating to /clips is instant. */
export const prefetchClips = list.prefetch;

interface UseClipsReturn {
	clips: Ref<Clip[]>;
	loading: Ref<boolean>;
	errorMessage: Ref<string | null>;
}

export function useClips(): UseClipsReturn {
	const { data, error, isFetching } = list.use();

	return {
		clips: computed(() => get(data) ?? []),
		loading: computed(() => get(isFetching) && !get(data)),
		errorMessage: computed(() => (get(error) ? String(get(error)) : null))
	};
}
