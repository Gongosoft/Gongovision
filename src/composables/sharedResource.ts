import { get, useFetch } from '@vueuse/core';
import type { UseFetchReturn } from '@vueuse/core';

/** The slice of a `useFetch` result this helper exposes. */
export type SharedRequest<T> = Pick<UseFetchReturn<T>, 'data' | 'error' | 'isFetching' | 'execute'>;

export interface SharedResource<T> {
	/** Reactive state for a component. Starts the request on first call. */
	use: () => SharedRequest<T>;
	/** Warm the cache from anywhere, including another page's setup. */
	prefetch: () => void;
}

/**
 * A JSON request that is created once per URL and shared by every caller.
 *
 * Two things make it worth wrapping rather than calling `useFetch` directly:
 *
 * - `immediate: false` plus the explicit `execute()` below lets a page warm the cache for a later route without a
 *   component to render it.
 * - the state lives at module scope, so the grid and the player never fetch the same list twice.
 */
export function sharedResource<T>(url: string): SharedResource<T | null> {
	let request: SharedRequest<T | null> | null = null;

	function resolve(): SharedRequest<T | null> {
		request ??= useFetch(url, { immediate: false }).get().json<T | null>();
		const { data, isFetching, error, execute } = request;
		// Once it has been requested (or has failed) this is a no-op; `execute` is the retry path.
		if (!get(data) && !get(isFetching) && !get(error)) {
			void execute();
		}
		return request;
	}

	return { use: resolve, prefetch: (): void => void resolve() };
}
