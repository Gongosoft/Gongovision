import { XMLParser } from 'fast-xml-parser';
import { compactSearchText } from '@/utils/search.ts';

/** What is used of a Jellyfin .nfo file. */
export interface NFO {
	kind: 'Cinemas' | 'Series' | 'Music Video';
	title: string | null;
	originalTitle: string | null;
	year: number | null;
	plot: string | null;
	runtimeMin: number | null;
	genres: string[];
	/** free-form keywords, only used for searching */
	keywords: string[];
	/** as Jellyfin's container sees it */
	poster: string | null;
}

/** Every value stays a string: titles like `2001` and `1941` are not numbers. */
const parser = new XMLParser({ parseTagValue: false, isArray: (name): boolean => name === 'CollectionItem' });

const KINDS: Record<string, NFO['kind']> = { tvshow: 'Series', musicvideo: 'Music Video' };

/** One name per genre: TMDB, TVDB and hand-written files each have their own. */
const GENRES: Record<string, string[]> = {
	'action & adventure': ['Action', 'Adventure'],
	'computer animation': ['Computer Animation'],
	'game-show': ['Game Show'],
	'sci-fi': ['Science Fiction'],
	'sci-fi & fantasy': ['Science Fiction', 'Fantasy'],
	'sport': ['Sports'],
	'talk-show': ['Talk'],
	'war & politics': ['War', 'Politics'],
	// the whole collection is gongo
	'gongo': []
};
/** Jellyfin tags that are about the library, not the video. */
const LIBRARY_TAGS = new Set(['gongo', 'hidden']);

const FOLDER_YEAR = /\s*\((?<year>\d{4})\)$/;

/** `Alibaba (2002)` -> `Alibaba` and 2002 */
export function parseFolder(folder: string): { title: string; year: number | null } {
	const year = FOLDER_YEAR.exec(folder)?.groups?.year;
	return { title: folder.replace(FOLDER_YEAR, ''), year: year ? Number(year) : null };
}

function ascii(text: string): string {
	return text
		.normalize('NFKD')
		.replace(/\p{M}+|['’]/gu, '')
		.toLowerCase()
		.replace(/[^a-z\d]+/g, '-')
		.replace(/^-|-$/g, '');
}

/**
 * `Alibaba (2002)` -> `alibaba-2002`: an item's public name, in URLs, artwork folders and R2 keys.
 *
 * Made from the folder, which is unique and steadier than a title. ASCII only, so it reads the same
 * everywhere; null when the folder has no ASCII title to make one from.
 */
export function folderSlug(folder: string): string | null {
	const { title, year } = parseFolder(folder);
	const name = ascii(title);
	if (!name) {
		return null;
	}
	return year ? `${name}-${year}` : name;
}

/** The paths in a Jellyfin collection.xml, as Jellyfin's container sees them. */
export function parseCollection(xml: string): string[] {
	const { Item } = parser.parse(xml.replace(/^\uFEFF/, '')) as {
		Item?: { CollectionItems?: { CollectionItem?: { Path?: string }[] } };
	};
	return (Item?.CollectionItems?.CollectionItem ?? []).flatMap(({ Path }) => Path ?? []);
}

/** A tag that appears more than once is an array. */
function texts(value: unknown): string[] {
	return [value]
		.flat()
		.filter((entry) => typeof entry === 'string')
		.map((entry) => entry.trim())
		.filter((entry) => entry !== '');
}

const text = (value: unknown): string | null => texts(value)[0] ?? null;

function integer(value: unknown): number | null {
	const parsed = Number.parseInt(text(value) ?? '', 10);
	return parsed > 0 ? parsed : null;
}

/** scraped descriptions can have markup in them */
function cleanPlot(plot: string | null): string | null {
	return (
		plot
			?.replace(/<br\s*\/?>/gi, '\n')
			.replace(/<[^>]+>/g, '')
			.trim() || null
	);
}

const cleanGenres = (genres: string[]): string[] => [
	...new Set(genres.flatMap((genre) => GENRES[genre.toLowerCase()] ?? genre))
];
const cleanTags = (tags: string[]): string[] => tags.filter((tag) => !LIBRARY_TAGS.has(tag.toLowerCase()));

export function parseNFO(xml: string): NFO {
	const [name, root] = Object.entries(
		parser.parse(xml.replace(/^\uFEFF/, '')) as Record<string, Record<string, unknown>>
	).find(([tag]) => !tag.startsWith('?')) ?? ['movie', {}];
	const art = (root.art || {}) as Record<string, unknown>;
	return {
		kind: KINDS[name] ?? 'Cinemas',
		title: text(root.title),
		originalTitle: text(root.originaltitle),
		year: integer(root.year),
		plot: cleanPlot(text(root.plot)),
		runtimeMin: integer(root.runtime),
		genres: cleanGenres(texts(root.genre)),
		keywords: cleanTags(texts(root.tag)),
		poster: text(art.poster)
	};
}

/** used columns of `BaseItems` in Jellyfin's database */
export interface LibraryRow {
	Type: string;
	Name: string | null;
	OriginalTitle: string | null;
	ProductionYear: number | null;
	Overview: string | null;
	RunTimeTicks: number | null;
	/** separated by `|`, like `Tags` */
	Genres: string | null;
	Tags: string | null;
	/** from `BaseItemImageInfos` */
	Poster: string | null;
}

const TICKS_PER_MINUTE = 600_000_000;

/** for videos without a .nfo file */
export function nfoFromLibrary(row: LibraryRow): NFO {
	const type = row.Type.split('.').at(-1)?.toLowerCase() ?? '';
	return {
		kind: type === 'series' ? 'Series' : (KINDS[type] ?? 'Cinemas'),
		title: row.Name,
		originalTitle: row.OriginalTitle,
		year: row.ProductionYear,
		plot: cleanPlot(row.Overview),
		runtimeMin: row.RunTimeTicks ? Math.round(row.RunTimeTicks / TICKS_PER_MINUTE) : null,
		genres: cleanGenres(texts(row.Genres?.split('|'))),
		keywords: cleanTags(texts(row.Tags?.split('|'))),
		poster: row.Poster
	};
}

/** Other names an item goes by, without ones that only differ in punctuation or a trailing year. */
export function aliasesOf(title: string, others: (string | null)[]): string[] {
	const seen = new Set(['', compactSearchText(title)]);
	return others.flatMap((other) => {
		const name = other?.replace(FOLDER_YEAR, '') ?? '';
		const key = compactSearchText(name);
		if (seen.has(key)) {
			return [];
		}
		seen.add(key);
		return [name];
	});
}
