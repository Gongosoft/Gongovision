import { computed, shallowRef } from 'vue';
import { useLocalStorage } from '@vueuse/core';
import {
	BUILT_IN_THEMES,
	DEFAULT_THEME_ID,
	nextTheme,
	parseThemeIndex,
	skinImageUrls,
	skinVars,
	themeCredit,
	THEMES_URL
} from '@/lib/schedule/themes.ts';
import type { ComputedRef, ShallowRef } from 'vue';
import type { GuideTheme, Skin } from '@/lib/schedule/themes.ts';

const [CLASSIC] = BUILT_IN_THEMES as [GuideTheme, ...GuideTheme[]];

async function getJson(url: string): Promise<unknown> {
	const response = await fetch(url);
	if (!response.ok) {
		throw new Error(`${url}: ${response.status}`);
	}
	return response.json();
}

async function preload(url: string): Promise<void> {
	const image = new Image();
	image.src = url;
	await image.decode();
}

/** a Mac theme's CSS variables, once its images have loaded */
async function loadSkinVars(id: string): Promise<Record<string, string>> {
	const skin = (await getJson(`${THEMES_URL}${id}/skin.json`)) as Skin;
	await Promise.all(skinImageUrls(id, skin).map(preload));
	return skinVars(id, skin);
}

export interface GuideThemeState {
	theme: ShallowRef<GuideTheme>;
	/** CSS variables for the current theme (none for the built-in ones) */
	vars: ShallowRef<Record<string, string>>;
	/** osmo's tooltip */
	credit: ComputedRef<string>;
	/** load the list and the saved theme; safe to call on every open */
	start: () => Promise<void>;
	/** go to the next theme */
	cycle: () => Promise<void>;
}

/**
 * The guide's theme. The viewer's choice is kept in localStorage. The theme list and the Mac
 * themes' art load the first time they're needed; if they can't, only the built-in themes
 * are offered.
 */
export function useGuideTheme(): GuideThemeState {
	const savedId = useLocalStorage('gongo.guide-theme', DEFAULT_THEME_ID);
	const themes = shallowRef<GuideTheme[]>(BUILT_IN_THEMES);
	const theme = shallowRef<GuideTheme>(CLASSIC);
	const vars = shallowRef<Record<string, string>>({});
	const skins = new Map<string, Promise<Record<string, string>>>();

	let index: Promise<void> | null = null;
	/** only the latest change of theme applies, however quickly osmo is clicked */
	let latest = 0;
	/** the theme last asked for, which may still be loading */
	let requested = CLASSIC.id;

	async function fetchIndex(): Promise<void> {
		try {
			themes.value = [...BUILT_IN_THEMES, ...parseThemeIndex(await getJson(`${THEMES_URL}index.json`))];
		} catch {
			// no list: the built-in themes only
		}
	}

	async function loadIndex(): Promise<void> {
		index ??= fetchIndex();
		await index;
	}

	async function loadSkin(id: string): Promise<Record<string, string>> {
		let skin = skins.get(id);
		if (!skin) {
			skin = loadSkinVars(id);
			skins.set(id, skin);
		}
		try {
			return await skin;
		} catch (error) {
			// a failed load can be tried again later
			skins.delete(id);
			throw error;
		}
	}

	async function apply(id: string): Promise<void> {
		const run = ++latest;
		requested = id;
		const chosen = themes.value.find((candidate) => candidate.id === id) ?? CLASSIC;
		let chosenVars: Record<string, string> = {};
		if (chosen.family === 'kaleidoscope') {
			try {
				chosenVars = await loadSkin(chosen.id);
			} catch {
				if (run === latest) {
					theme.value = CLASSIC;
					vars.value = {};
				}
				return;
			}
		}
		if (run === latest) {
			theme.value = chosen;
			vars.value = chosenVars;
			savedId.value = chosen.id;
		}
	}

	async function restore(): Promise<void> {
		if (savedId.value !== DEFAULT_THEME_ID) {
			await loadIndex();
			await apply(savedId.value);
		}
	}

	let started: Promise<void> | null = null;

	async function start(): Promise<void> {
		started ??= restore();
		await started;
	}

	async function cycle(): Promise<void> {
		await loadIndex();
		const next = nextTheme(themes.value, requested);
		if (next) {
			await apply(next.id);
		}
	}

	const credit = computed(() => themeCredit(theme.value));

	return { theme, vars, credit, start, cycle };
}
