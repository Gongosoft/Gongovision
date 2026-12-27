export interface Tag {
	id: number;
	name: string;
	/** 'Type', 'Genre / subject', 'Source', ... */
	group: string;
	groupPosition: number;
	position: number;
}

export interface TagGroup {
	name: string;
	tags: Tag[];
}

export interface Program {
	id: number;
	/** stable across databases: the AI Search document id and the artwork folder name */
	slug: string;
	title: string;
	aliases: string[];
	year: number | null;
	/** '1999', '1999?', '2000s' */
	yearLabel: string | null;
	overview: string | null;
	/** one episode's, for a series */
	runtimeMin: number | null;
	tagIds: number[];
}

/** `/programs/list`: the whole catalogue, which the client filters and facets itself. */
export interface ProgramListResponse {
	tags: Tag[];
	programs: Program[];
}

export interface ProgramSearchHit {
	slug: string;
	/**
	 * `keyword`: the BM25 half matched the text, so it is reliably relevant.
	 * `semantic`: only the embeddings matched, so it is a suggestion at best.
	 */
	match: 'keyword' | 'semantic';
	/** the fused score for keyword hits, the vector score for semantic ones; only the order is meaningful */
	score: number;
}

/** `/programs/search?q=` */
export interface ProgramSearchResponse {
	/** the normalised query these results answer */
	query: string;
	results: ProgramSearchHit[];
}

/**
 * Frames taken through a video, on sheets of `columns` × `rows`, in R2 at
 * `programs/<slug>/trickplay-<version>-<sheet>.avif`. Written by `src/scripts/syncJellyfin.ts`.
 */
export interface Trickplay {
	version: string;
	/** frames in total */
	count: number;
	/** seconds between frames */
	interval: number;
	/** of one frame, in pixels */
	width: number;
	height: number;
	columns: number;
	rows: number;
}

export interface EpisodeTrickplay extends Trickplay {
	/** the sheets are in `programs/<slug>/<folder>/`; episodes in the same video share them */
	folder: string;
}

export interface Episode {
	/** `s01e02`; the same as in `VODProgram.episodeCode` */
	code: string;
	/** 0 for specials */
	season: number;
	number: number;
	title: string | null;
	overview: string | null;
	airedOn: string | null;
	trickplay: EpisodeTrickplay | null;
}

/** Bundled artwork from `src/assets/images/programs/<slug>/`. */
export interface ProgramImages {
	/** 2:3 */
	poster: string | null;
	/** 16:9, usually with the title on it */
	thumb: string | null;
	/** 16:9, in file-name order */
	backdrops: string[];
	/** transparent title art */
	logo: string | null;
}
