/** One segment of a VOD, as listed by `/vods/list`. */
export interface VODProgram {
	slug: string;
	title: string;
	startS: number;
	endS: number;
	/** what was on, as text */
	episode: string | null;
	/** `s01e02` when it is known exactly */
	episodeCode: string | null;
}

export interface VOD {
	/** filename stem, eg. '[2026-01-04] Licensed 2 Gongo': the /vods/:title key */
	name: string;
	title: string | null;
	airedOn: string | null;
	duration: number | null;
	size: number;
	chatSize: number | null;
	/** false when the VOD is known but not in the bucket (yet) */
	available: boolean;
	/** null whenever `available` is false */
	url: string | null;
	/** the programs this VOD contains, in playback order */
	programs: VODProgram[];
	/** resolved client-side from the bundled AVIF glob, not from D1 */
	thumbnail?: string | null;
}

export interface Clip {
	name: string;
	url: string;
	size: number;
	title?: string | null;
	author?: string | null;
	airedOn?: string | null;
}
