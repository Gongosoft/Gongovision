import { nextTick } from 'vue';
import { describe, expect, it } from 'vite-plus/test';
import { OWN_THEMES } from '@/lib/kaleidoscope/themes.ts';
import { useKaleidoscopeTheme } from '@/composables/useKaleidoscopeTheme.ts';
import type { StorageLike } from '@vueuse/core';

const KEY = 'gongo.guide-theme';
const themes = OWN_THEMES;

function memoryStorage(saved?: string): StorageLike & { data: Map<string, string> } {
	const data = new Map<string, string>(saved === undefined ? [] : [[KEY, saved]]);
	return {
		data,
		getItem: (key) => data.get(key) ?? null,
		setItem: (key, value) => void data.set(key, value),
		removeItem: (key) => void data.delete(key)
	};
}

describe('useKaleidoscopeTheme', () => {
	it('goes through the themes, wraps round and remembers', async () => {
		const storage = memoryStorage();
		const { theme, cycle } = useKaleidoscopeTheme({ themes, storage });
		const seen = [theme.value.id];
		for (const _ of themes) {
			cycle();
			seen.push(theme.value.id);
		}
		expect(seen).toEqual(['classic', 'gongo-dusk', 'gongo', 'classic']);
		cycle();
		await nextTick();
		expect(storage.data.get(KEY)).toBe('gongo-dusk');
	});

	it('starts with the saved theme', () => {
		const { theme } = useKaleidoscopeTheme({ themes, storage: memoryStorage('gongo') });
		expect(theme.value.id).toBe('gongo');
	});

	it('shows the default for a theme that is gone, and goes on from there', async () => {
		const storage = memoryStorage('gone');
		const { theme, cycle } = useKaleidoscopeTheme({ themes, storage });
		await nextTick();
		expect(theme.value.id).toBe('classic');
		expect(storage.data.get(KEY)).toBe('gone');
		cycle();
		expect(theme.value.id).toBe('gongo-dusk');
	});
});
