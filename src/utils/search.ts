/**
 * Text normalisation shared by the worker, the client and the import script.
 *
 * Nothing here imports `cloudflare:workers`, so a node script can use it too.
 */

/** Combining marks left over after NFKD, which is how diacritics are stripped. */
const COMBINING_MARKS = /\p{M}+/gu;
/** Everything that is not a letter or a number becomes a word separator. */
const NON_WORD = /[^\p{L}\p{N}]+/gu;

/** AI Search queries shorter than this are mostly noise, so the client never sends them. */
export const MIN_QUERY_LENGTH = 2;
/** Long enough for any title; anything longer is not a search box query. */
export const MAX_QUERY_LENGTH = 100;

/**
 * Lowercase, strip diacritics, turn punctuation into single spaces.
 *
 * Mirrors Jellyfin's `StringExtensions.GetCleanValue`. The output is what
 * `vod_programs.search_text` stores.
 */
export function normalizeSearchText(text: string): string {
	return text.normalize('NFKD').replace(COMBINING_MARKS, '').toLowerCase().replace(NON_WORD, ' ').trim();
}

/** The same text with the separators removed, so `X-Play` and `xplay` become one string. */
export function compactSearchText(text: string): string {
	return normalizeSearchText(text).replaceAll(' ', '');
}

/**
 * The document written to `vod_programs.search_text` and indexed by AI Search as `keywords`.
 *
 * Both the spaced and the compact form are stored: the spaced form keeps word order (so
 * `star trek` stays a phrase) and the compact form makes punctuation optional, so `xplay`
 * keyword-matches `X-Play` without leaning on the vector half of the search.
 */
export function buildSearchText(...parts: (string | null | undefined)[]): string {
	const spaced = parts.filter(Boolean).map((part) => normalizeSearchText(part!));
	const compact = spaced.map((part) => part.replaceAll(' ', '')).filter((part) => part !== '');
	return [...new Set([...spaced, ...compact])].join(' ');
}

/**
 * The form a query is sent and cached in.
 *
 * Deliberately lighter than {@link normalizeSearchText}: punctuation is kept because it carries
 * meaning for AI Search (`x-play` vs `x play`), but case and spacing are not, so `Great  Chefs` and
 * `great chefs` share one edge-cache entry and one billed query.
 */
export function normalizeQuery(text: string): string {
	return text.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim().slice(0, MAX_QUERY_LENGTH);
}

/** Levenshtein distance, single-row dynamic programming. */
function editDistance(a: string, b: string): number {
	if (a === b) {
		return 0;
	}
	if (a.length === 0 || b.length === 0) {
		return a.length + b.length;
	}
	let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
	for (let i = 1; i <= a.length; i += 1) {
		const current = [i];
		for (let j = 1; j <= b.length; j += 1) {
			const substitution = previous[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1);
			current[j] = Math.min(current[j - 1]! + 1, previous[j]! + 1, substitution);
		}
		previous = current;
	}
	return previous[b.length]!;
}

/** `1` for identical words, falling to `0` as edits approach the longer length. */
function wordSimilarity(word: string, candidate: string): number {
	if (word === candidate) {
		return 1;
	}
	// A half-typed word scores well: `comp` should find `computer`.
	if (candidate.startsWith(word)) {
		return 0.9;
	}
	const whole = 1 - editDistance(word, candidate) / Math.max(word.length, candidate.length);
	if (candidate.length <= word.length) {
		return whole;
	}
	// A typo in a half-typed or singular word: `xhef` against `chefs`, `compt` against `computer`.
	return Math.max(whole, 1 - editDistance(word, candidate.slice(0, word.length)) / word.length);
}

/** Every query word needs a title word at least this close. */
const FUZZY_WORD_THRESHOLD = 0.75;
/** Shorter words (`of`, `x`) carry too little to fuzz on and are left to the other matchers. */
const FUZZY_MIN_WORD = 3;

/**
 * Typo-tolerant title match, `0` (no match) to `1`.
 *
 * Word by word and all words required: `great xhef` finds 'Great Chef' because `xhef` is one
 * edit from `chef`, and `iron chief` finds 'Iron Chef'. AI Search handles neither (its keyword
 * index needs exact trigrams, and the embeddings of short titles are too vague to rescue a typo),
 * while the whole catalogue is already on the client, so this costs nothing.
 */
export function fuzzyScore(query: string, candidate: string): number {
	const words = normalizeSearchText(query)
		.split(' ')
		.filter((word) => word.length >= FUZZY_MIN_WORD);
	const candidateWords = normalizeSearchText(candidate).split(' ').filter(Boolean);
	if (words.length === 0 || candidateWords.length === 0) {
		return 0;
	}
	let total = 0;
	for (const word of words) {
		let best = 0;
		for (const candidateWord of candidateWords) {
			best = Math.max(best, wordSimilarity(word, candidateWord));
		}
		if (best < FUZZY_WORD_THRESHOLD) {
			return 0;
		}
		total += best;
	}
	return total / words.length;
}

/**
 * Plain substring match on the normalised and the compact forms.
 *
 * The free local half of search: it covers titles AI Search ranks below its threshold, and is
 * all there is when AI Search is unreachable.
 */
export function matchesText(query: string, ...haystacks: (string | null | undefined)[]): boolean {
	const needle = normalizeSearchText(query);
	if (needle === '') {
		return false;
	}
	const compactNeedle = needle.replaceAll(' ', '');
	return haystacks.some((haystack) => {
		if (!haystack) {
			return false;
		}
		const normalized = normalizeSearchText(haystack);
		return normalized.includes(needle) || normalized.replaceAll(' ', '').includes(compactNeedle);
	});
}
