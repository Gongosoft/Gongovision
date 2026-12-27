/**
 * Looks for the TV guide: three of its own, then classic Mac OS ones.
 *
 * Those are schemes for Kaleidoscope (https://macthemes.garden), converted by the Stream Manager's tools into
 * src/assets/images/kaleidoscope/. Its track.png is called groove.png there, because ad blockers block the
 * former and that would take the player down with it on the dev server.
 */

export type ThemeFamily = 'classic' | 'gongo' | 'kaleidoscope';

export interface GuideTheme {
	id: string;
	name: string;
	family: ThemeFamily;
	/** who made it, and when */
	credit: string | null;
	/** CSS variables */
	vars: Record<string, string>;
}

/** what is used of a theme's skin.json */
export interface Skin {
	id: string;
	name: string;
	author: string;
	year: number;
	/** CSS variable -> value; sizes are in the theme's own pixels */
	vars: Record<string, number | string>;
	/** image -> width and height */
	sizes: { fill: [number, number] };
	/** role -> colour */
	palette: Record<string, string>;
}

export const DEFAULT_THEME_ID = 'classic';

export const OWN_THEMES: GuideTheme[] = [
	{ id: DEFAULT_THEME_ID, name: 'Gongo classic', family: 'classic', credit: null, vars: {} },
	{ id: 'gongo-dusk', name: 'Gongo dusk', family: 'gongo', credit: null, vars: {} },
	{ id: 'gongo', name: 'Gongo neon', family: 'gongo', credit: null, vars: {} }
];

const ART_FILE = /(?<id>[^/]+)\/(?<name>[^/]+)\.png$/;

/**
 * The guide's CSS variables for a skin: its images as `--k-<name>`, its sizes as they are (the CSS scales
 * them) and its colours as `--c-<role>`.
 */
function skinVars({ vars, sizes, palette }: Skin, images: Record<string, string>): Record<string, string> {
	return Object.fromEntries([
		...Object.entries(vars).map(([name, value]) => [name, String(value)]),
		...Object.entries(images).map(([name, url]) => [`--k-${name}`, `url("${url}")`]),
		...Object.entries(palette).map(([role, colour]) => [`--c-${role}`, colour]),
		['--k-fillh', String(sizes.fill[1])]
	]);
}

/** Themes from what is in their folders; `art` maps the path of each image to its URL. */
export function kaleidoscopeThemes(skins: Skin[], art: Record<string, string>): GuideTheme[] {
	const images = new Map<string, Record<string, string>>();
	for (const [path, url] of Object.entries(art)) {
		const { id, name } = ART_FILE.exec(path)?.groups ?? {};
		if (id && name) {
			images.set(id, { ...images.get(id), [name]: url });
		}
	}
	return skins
		.toSorted((a, b) => a.name.localeCompare(b.name))
		.map((skin) => ({
			id: skin.id,
			name: skin.name,
			family: 'kaleidoscope',
			credit: `${skin.author}, ${skin.year}`,
			vars: skinVars(skin, images.get(skin.id) ?? {})
		}));
}
