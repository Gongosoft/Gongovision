import { computed } from 'vue';
import { get, useStorage } from '@vueuse/core';
import { DEFAULT_THEME_ID, kaleidoscopeThemes, OWN_THEMES } from '@/lib/kaleidoscope/themes.ts';
import type { ComputedRef } from 'vue';
import type { StorageLike } from '@vueuse/core';
import type { GuideTheme, Skin } from '@/lib/kaleidoscope/themes.ts';

const THEMES: GuideTheme[] = [
	...OWN_THEMES,
	...kaleidoscopeThemes(
		Object.values(
			import.meta.glob<Skin>('@/assets/images/kaleidoscope/*/skin.json', { eager: true, import: 'default' })
		),
		// tiny, so they end up in the bundle itself
		import.meta.glob<string>('@/assets/images/kaleidoscope/*/*.png', { eager: true, import: 'default' })
	)
];

interface UseKaleidoscopeThemeOptions {
	themes?: GuideTheme[];
	storage?: StorageLike;
}

interface UseKaleidoscopeThemeReturn {
	theme: ComputedRef<GuideTheme>;
	/** go to the next theme, and remember it */
	cycle: () => void;
}

/** The TV guide's look, which the viewer picks. */
export function useKaleidoscopeTheme({
	themes = THEMES,
	storage
}: UseKaleidoscopeThemeOptions = {}): UseKaleidoscopeThemeReturn {
	const saved = useStorage('gongo.guide-theme', DEFAULT_THEME_ID, storage);
	/** the default for a saved theme that is gone, which stays saved in case it comes back */
	const index = computed(() =>
		Math.max(
			themes.findIndex(({ id }) => id === get(saved)),
			0
		)
	);

	return {
		theme: computed(() => themes[get(index)]!),
		cycle: () => {
			saved.value = themes[(get(index) + 1) % themes.length]!.id;
		}
	};
}
