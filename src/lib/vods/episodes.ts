import { XMLParser } from 'fast-xml-parser';

/** One episode, from TheTVDB's guide, the Jellyfin library or both. */
export interface Episode {
	/** 0 for specials */
	season: number;
	number: number;
	title: string | null;
	overview: string | null;
	/** 'YYYY-MM-DD' */
	airedOn: string | null;
}

type Details = Pick<Episode, 'title' | 'overview' | 'airedOn'>;

/** Which episodes a video file has: usually one, but `S01E01-E04` has four. */
export interface EpisodeRange {
	season: number;
	first: number;
	last: number;
}

const parser = new XMLParser({
	parseTagValue: false,
	isArray: (name): boolean => name === 'Episode',
	// a guide with hundreds of descriptions has more `&quot;`s than the default limits allow
	processEntities: { enabled: true, maxTotalExpansions: 1_000_000, maxExpandedLength: 50_000_000 }
});

const EPISODE_CODE = /\bS(?<season>\d+)E(?<first>\d+)(?:-?E(?<last>\d+))?/i;

/** The address of a series' episode guide, from its tvshow.nfo. */
export function guideURL(nfo: string): string | null {
	const url = /<episodeguide>.*?(?<url>https?:\/\/[^<\s]+)/s.exec(nfo)?.groups?.url;
	return url?.replace(/^http:/, 'https:') ?? null;
}

export function parseEpisodeRange(file: string): EpisodeRange | null {
	const groups = EPISODE_CODE.exec(file.slice(file.lastIndexOf('/') + 1))?.groups;
	if (!groups) {
		return null;
	}
	const first = Number(groups.first);
	return { season: Number(groups.season), first, last: Math.max(Number(groups.last ?? first), first) };
}

/** TheTVDB escapes line breaks and apostrophes by number, some of them twice, which the parser leaves alone. */
function decodeNumeric(escaped: string): string {
	return escaped
		.replace(/&#x(?<code>[\da-f]{1,6});/gi, (_match, code: string) =>
			String.fromCodePoint(Number.parseInt(code, 16))
		)
		.replace(/&#(?<code>\d{1,6});/g, (_match, code: string) => String.fromCodePoint(Number(code)))
		.replace(/\r\n?/g, '\n');
}

function text(value: unknown): string | null {
	const first: unknown = Array.isArray(value) ? value[0] : value;
	return typeof first === 'string' ? decodeNumeric(first).trim() || null : null;
}

const isDate = (value: string | null): string | null => (value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null);

/** `en.xml` from the zip an episode guide points to. */
export function parseGuide(xml: string): Episode[] {
	const { Data } = parser.parse(xml.replace(/^\uFEFF/, '')) as { Data?: { Episode?: Record<string, unknown>[] } };
	return (Data?.Episode ?? []).map((episode) => ({
		season: Number(text(episode.SeasonNumber) ?? 0),
		number: Number(text(episode.EpisodeNumber) ?? 0),
		title: text(episode.EpisodeName),
		overview: text(episode.Overview),
		airedOn: isDate(text(episode.FirstAired))
	}));
}

/** The parts of an episode's own .nfo that describe it. */
export function parseEpisodeNFO(xml: string): Details {
	const { episodedetails } = parser.parse(xml.replace(/^\uFEFF/, '')) as { episodedetails?: unknown };
	// a file with several episodes can have one block for each
	const details = ([episodedetails].flat()[0] || {}) as Record<string, unknown>;
	return { title: text(details.title), overview: text(details.plot), airedOn: isDate(text(details.aired)) };
}

const NO_DETAILS: Details = { title: null, overview: null, airedOn: null };

/** Whatever `first` leaves empty comes from `second`. */
function fillIn(first: Details, second: Details): Details {
	return {
		title: first.title ?? second.title,
		overview: first.overview ?? second.overview,
		airedOn: first.airedOn ?? second.airedOn
	};
}

/**
 * The guide's episodes plus any that only the library has, in order.
 *
 * The library describes the file that is actually there, so it wins over the guide. Not for a file
 * with several episodes, though: its description is about all of them together.
 */
export function mergeEpisodes(guide: Episode[], files: { range: EpisodeRange; details: Details | null }[]): Episode[] {
	const episodes = new Map(guide.map((episode) => [`${episode.season}:${episode.number}`, episode]));
	for (const { range, details } of files) {
		const own = details ?? NO_DETAILS;
		for (let number = range.first; number <= range.last; number += 1) {
			const key = `${range.season}:${number}`;
			const known = episodes.get(key) ?? NO_DETAILS;
			const described = range.first === range.last || known === NO_DETAILS ? fillIn(own, known) : known;
			episodes.set(key, { season: range.season, number, ...described });
		}
	}
	return [...episodes.values()].toSorted((a, b) => a.season - b.season || a.number - b.number);
}
