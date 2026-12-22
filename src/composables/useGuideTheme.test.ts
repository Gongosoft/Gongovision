import { nextTick } from 'vue';
import { useGuideTheme } from '@/composables/useGuideTheme.ts';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import type { StorageLike } from '@vueuse/core';

const KEY = 'gongo.guide-theme';
const INDEX = [{ id: 'royalty', name: 'Royalty', author: 'Gwendolyn' }];

function memoryStorage(saved?: string): StorageLike & { data: Map<string, string> } {
	const data = new Map<string, string>(saved === undefined ? [] : [[KEY, saved]]);
	return {
		data,
		getItem: (key) => data.get(key) ?? null,
		setItem: (key, value) => void data.set(key, value),
		removeItem: (key) => void data.delete(key)
	};
}

/** index.json answers with each response in turn; anything else is a 404 */
function stubIndex(...responses: ('fail' | 'ok')[]): ReturnType<typeof vi.fn> {
	const fetchMock = vi.fn(async (url: string) => {
		if (url.endsWith('index.json') && responses.shift() === 'ok') {
			return Response.json(INDEX);
		}
		return new Response('', { status: 404 });
	});
	vi.stubGlobal('fetch', fetchMock);
	return fetchMock;
}

afterEach(() => {
	vi.unstubAllGlobals();
});

describe('useGuideTheme', () => {
	it('tries the theme list again after it failed to load', async () => {
		const fetchMock = stubIndex('fail', 'ok');
		const state = useGuideTheme(memoryStorage());
		await state.cycle();
		expect(state.theme.value.id).toBe('gongo-dusk');
		await state.cycle();
		await state.cycle();
		// the list loaded the second time, so Royalty came after Gongo neon (its art 404s here)
		const urls = fetchMock.mock.calls.map(([url]) => url);
		expect(urls).toEqual([
			'/r2/guide-themes/index.json',
			'/r2/guide-themes/index.json',
			'/r2/guide-themes/royalty/skin.json'
		]);
	});

	it("keeps the viewer's saved theme when the list can't be loaded", async () => {
		stubIndex('fail');
		const storage = memoryStorage('royalty');
		const state = useGuideTheme(storage);
		await state.start();
		await nextTick();
		expect(state.theme.value.id).toBe('classic');
		expect(storage.data.get(KEY)).toBe('royalty');
	});

	it('goes on from the default when the saved theme is gone', async () => {
		stubIndex('ok');
		const state = useGuideTheme(memoryStorage('removed-theme'));
		await state.start();
		expect(state.theme.value.id).toBe('classic');
		await state.cycle();
		expect(state.theme.value.id).toBe('gongo-dusk');
	});
});
