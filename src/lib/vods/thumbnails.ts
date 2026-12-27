import { compactSearchText } from '@/utils/search.ts';

/** `[2025-03-09@06-16-31] shpungo`: the time is only there when one day has two of the same title */
const NAME = /^\[(?<date>\d{4}-\d{2}-\d{2})(?:@[\d-]+)?\]\s*(?<title>.*)$/;
const DAY_MS = 86_400_000;
/**
 * How long after the stream a thumbnail may be dated.
 *
 * Most differ by a day (stream start against export), but old streams were exported in batches up
 * to two months later. A repeated title further away than that is a different stream.
 */
const MAX_DAYS_LATE = 62;

interface ParsedName {
	name: string;
	/** title without punctuation, which file names spell differently (`?` as `？`, `/` as `⧸` or a space) */
	key: string;
	day: number;
}

function parse(name: string): ParsedName | null {
	const { date, title } = NAME.exec(name)?.groups ?? {};
	const key = compactSearchText(title ?? '');
	return date && key ? { name, key, day: Date.parse(date) / DAY_MS } : null;
}

/**
 * Pair VOD names with thumbnail names: exact matches first, then the same title dated the same day
 * or soon after. Each thumbnail is used once, so two streams called 'shpungo' get one each.
 */
export function matchThumbnails(vodNames: string[], thumbnailNames: string[]): Map<string, string> {
	const available = new Set(thumbnailNames);
	const matched = new Map<string, string>();
	for (const name of vodNames) {
		if (available.delete(name)) {
			matched.set(name, name);
		}
	}

	const byKey = new Map<string, ParsedName[]>();
	for (const name of available) {
		const thumbnail = parse(name);
		if (thumbnail) {
			byKey.set(thumbnail.key, [...(byKey.get(thumbnail.key) ?? []), thumbnail]);
		}
	}

	const pairs = vodNames
		.filter((name) => !matched.has(name))
		.flatMap((name) => {
			const vod = parse(name);
			return (vod ? (byKey.get(vod.key) ?? []) : []).map((thumbnail) => ({
				vod: name,
				thumbnail: thumbnail.name,
				late: thumbnail.day - vod!.day
			}));
		})
		.filter(({ late }) => late >= 0 && late <= MAX_DAYS_LATE)
		.toSorted((a, b) => a.late - b.late || a.thumbnail.localeCompare(b.thumbnail));

	for (const { vod, thumbnail } of pairs) {
		if (!matched.has(vod) && available.delete(thumbnail)) {
			matched.set(vod, thumbnail);
		}
	}
	return matched;
}
