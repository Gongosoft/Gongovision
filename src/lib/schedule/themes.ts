/**
 * Themes for the TV guide.
 *
 * Three are built in: the guide's own look, Gongo dusk and Gongo neon (the Stream Manager panel's
 * default).
 * The rest are classic Mac OS (Kaleidoscope) schemes, converted by the Stream Manager's tools.
 * Their art belongs to its authors, who allowed it on the site but not in this repo, so it's
 * served from R2 at /r2/guide-themes/: an index.json, then a folder per theme with a skin.json
 * and its images.
 */

export type ThemeFamily = 'classic' | 'gongo' | 'kaleidoscope';

export interface GuideTheme {
	id: string;
	name: string;
	author: string;
	family: ThemeFamily;
}

/** an entry of /r2/guide-themes/index.json */
export interface ThemeIndexEntry {
	id: string;
	name: string;
	author: string;
	year: number;
}

/** the parts of a theme's skin.json the guide uses */
export interface Skin {
	/** CSS variable → image file in the theme's folder */
	images: Record<string, string>;
	/** CSS variable → value; sizes are in scheme pixels */
	vars: Record<string, number | string>;
	sizes: Record<string, [number, number]>;
	palette: Record<PaletteRole, string>;
}

export const PALETTE_ROLES = [
	'desk',
	'bg',
	'text',
	'muted',
	'label',
	'acc1',
	'acc2',
	'acc3',
	'amber',
	'red',
	'line'
] as const;
export type PaletteRole = (typeof PALETTE_ROLES)[number];

export const THEMES_URL = '/r2/guide-themes/';
export const DEFAULT_THEME_ID = 'classic';

export const BUILT_IN_THEMES: GuideTheme[] = [
	{ id: DEFAULT_THEME_ID, name: 'Gongo classic', author: '', family: 'classic' },
	{ id: 'gongo-dusk', name: 'Gongo dusk', author: '', family: 'gongo' },
	{ id: 'gongo', name: 'Gongo neon', author: '', family: 'gongo' }
];

const SAFE_ID = /^[a-z\d][a-z\d-]*$/;
const SAFE_FILE = /^[\w-]+\.png$/;
const SAFE_VALUE = /^[\w #.%-]+$/;

/** the index's entries that look right; anything else is skipped */
export function parseThemeIndex(data: unknown): GuideTheme[] {
	if (!Array.isArray(data)) {
		return [];
	}
	const themes: GuideTheme[] = [];
	for (const entry of data as Partial<ThemeIndexEntry>[]) {
		if (typeof entry?.id === 'string' && SAFE_ID.test(entry.id) && typeof entry.name === 'string') {
			themes.push({
				id: entry.id,
				name: entry.name.slice(0, 60),
				author: typeof entry.author === 'string' ? entry.author.slice(0, 60) : '',
				family: 'kaleidoscope'
			});
		}
	}
	return themes;
}

/** the theme after `current`, wrapping round to the first */
export function nextTheme(themes: GuideTheme[], current: string): GuideTheme | undefined {
	const index = themes.findIndex((theme) => theme.id === current);
	return themes[(index + 1) % themes.length];
}

/** for osmo's tooltip: the theme, its author, and a hint that clicking changes it */
export function themeCredit(theme: GuideTheme): string {
	const by = theme.author ? ` by ${theme.author}` : '';
	return `Theme: ${theme.name}${by} (click for the next one)`;
}

/** every image a skin uses, as URLs, to load before the theme is shown */
export function skinImageUrls(id: string, skin: Skin): string[] {
	return [...new Set(Object.values(skin.images))]
		.filter((file) => SAFE_FILE.test(file))
		.map((file) => `${THEMES_URL}${id}/${file}`);
}

/**
 * The CSS variables that draw a Kaleidoscope theme: its images, its frame and bar sizes
 * (in scheme pixels; the guide's CSS scales them) and its colours as --c-* roles.
 * Values that don't look like plain numbers, colours or keywords are dropped, so a
 * bad skin.json can't inject CSS.
 */
export function skinVars(id: string, skin: Skin): Record<string, string> {
	const vars: Record<string, string> = {};
	for (const [name, file] of Object.entries(skin.images)) {
		if (name.startsWith('--k-') && SAFE_FILE.test(file)) {
			vars[name] = `url("${THEMES_URL}${id}/${file}")`;
		}
	}
	for (const [name, value] of Object.entries(skin.vars)) {
		if (name.startsWith('--k-') && SAFE_VALUE.test(String(value))) {
			vars[name] = String(value);
		}
	}
	const fill = skin.sizes.fill?.[1];
	if (typeof fill === 'number') {
		vars['--k-fillh'] = String(fill);
	}
	for (const role of PALETTE_ROLES) {
		const color = skin.palette[role];
		if (typeof color === 'string' && /^#[\da-f]{6}$/i.test(color)) {
			vars[`--c-${role}`] = color;
		}
	}
	return vars;
}
