import type { ProgramImages } from '@/types/program.d.ts';

/**
 * Bundled program artwork, Jellyfin-style: one folder per program, named by `vod_programs.slug`.
 *
 * src/assets/images/programs/<slug>/poster.avif 2:3 cover (also: folder, cover)
 * src/assets/images/programs/<slug>/thumb.avif 16:9 cover (also: landscape)
 * src/assets/images/programs/<slug>/backdrop.avif 16:9 background (also: backdrop-2, backdrop2, fanart, background)
 * src/assets/images/programs/<slug>/logo.png transparent title (also: clearlogo)
 *
 * Every image is optional and any of avif/webp/png/jpg/svg works. `?no-inline` keeps each file a
 * hashed asset URL instead of a data URI in the bundle, so only the URLs ship with the app.
 */
const files = import.meta.glob<string>('@/assets/images/programs/*/*.{avif,webp,png,jpg,jpeg,svg}', {
	eager: true,
	import: 'default',
	query: '?no-inline'
});

const EMPTY: ProgramImages = Object.freeze({ poster: null, thumb: null, backdrops: [], logo: null });
const index = new Map<string, ProgramImages>();

const PROGRAM_FILE = /programs\/(?<slug>[^/]+)\/(?<file>[^/]+)\.[a-z]+$/;
const POSTER = /^(?:poster|folder|cover)$/;
const THUMB = /^(?:thumb|landscape)$/;
const BACKDROP = /^(?:backdrop|fanart|background)(?:-?\d+)?$/;
const LOGO = /^(?:logo|clearlogo)$/;

for (const [key, url] of Object.entries(files).toSorted(([a], [b]) =>
	a.localeCompare(b, undefined, { numeric: true })
)) {
	const { slug, file } = PROGRAM_FILE.exec(key)?.groups ?? {};
	if (!slug || !file) {
		continue;
	}
	const entry = index.get(slug) ?? { poster: null, thumb: null, backdrops: [], logo: null };
	const name = file.toLowerCase();
	if (POSTER.test(name)) {
		entry.poster ??= url;
	} else if (THUMB.test(name)) {
		entry.thumb ??= url;
	} else if (BACKDROP.test(name)) {
		// numeric sort above: `backdrop` before `backdrop-2`, `backdrop-10` after `backdrop-9`
		entry.backdrops.push(url);
	} else if (LOGO.test(name)) {
		entry.logo ??= url;
	} else {
		console.warn(`unrecognised program artwork: ${key}`);
		continue;
	}
	index.set(slug, entry);
}

/** A stable 0–359 hue per slug, so a show's placeholder art is the same colour everywhere. */
export function programHue(slug: string): number {
	let hash = 0;
	for (const char of slug) {
		hash = (hash * 31 + char.codePointAt(0)!) % 360;
	}
	return hash;
}

/** Bundled artwork for a program; empty when nothing is bundled, so callers draw a placeholder. */
export function programImages(slug: string | null | undefined): ProgramImages {
	return (slug && index.get(slug)) || EMPTY;
}
