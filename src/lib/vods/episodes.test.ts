import { describe, expect, it } from 'vite-plus/test';
import { guideURL, mergeEpisodes, parseEpisodeNFO, parseEpisodeRange, parseGuide } from '@/lib/vods/episodes.ts';
import type { Episode } from '@/lib/vods/episodes.ts';

const episode = (season: number, number: number, title: string | null = null): Episode => ({
	season,
	number,
	title,
	overview: null,
	airedOn: null
});

describe('guideURL', () => {
	it('finds the address, over https', () => {
		const nfo =
			'<tvshow><episodeguide>\n<url cache="1.xml">http://example.com/1/all/en.zip</url>\n</episodeguide></tvshow>';
		expect(guideURL(nfo)).toBe('https://example.com/1/all/en.zip');
		expect(guideURL('<tvshow><plot>http://example.com</plot></tvshow>')).toBeNull();
	});
});

describe('parseEpisodeRange', () => {
	it('reads single, year-numbered and multi-episode files', () => {
		expect(parseEpisodeRange('Season 1/Show (2000) - S01E02 - Title.mkv')).toEqual({
			season: 1,
			first: 2,
			last: 2
		});
		expect(parseEpisodeRange('Show - S2004E1218.mkv')).toEqual({ season: 2004, first: 1218, last: 1218 });
		expect(parseEpisodeRange('Show - S01E01-E04 - Disc 1.mp4')).toEqual({ season: 1, first: 1, last: 4 });
		expect(parseEpisodeRange('S01E01/Commercial.mkv')).toBeNull();
	});
});

describe('parseGuide', () => {
	it('decodes characters escaped by number', () => {
		const xml =
			'<Data><Episode><EpisodeName>Boy&#39;s</EpisodeName><Overview>A.&amp;#xD;&#xA;&#xD;&#xA;B</Overview></Episode></Data>';
		expect(parseGuide(xml)).toMatchObject([{ title: "Boy's", overview: 'A.\n\nB' }]);
	});

	it('reads episodes, also when there is only one or a lot of escaped text', () => {
		const xml = `<Data><Series/><Episode><SeasonNumber>1</SeasonNumber><EpisodeNumber>2</EpisodeNumber><EpisodeName>1984</EpisodeName><Overview>${'&quot;'.repeat(3000)}</Overview><FirstAired></FirstAired></Episode></Data>`;
		expect(parseGuide(xml)).toEqual([
			{ season: 1, number: 2, title: '1984', overview: '"'.repeat(3000), airedOn: null }
		]);
		expect(parseGuide('<Data></Data>')).toEqual([]);
	});
});

describe('mergeEpisodes', () => {
	it('prefers what the library says, and adds what the guide is missing', () => {
		const details = parseEpisodeNFO(
			'<episodedetails><title>Mine</title><aired>2001-01-01</aired></episodedetails>'
		);
		expect(
			mergeEpisodes(
				[episode(1, 1, 'Theirs'), episode(0, 1, 'Special')],
				[
					{ range: { season: 1, first: 1, last: 1 }, details },
					{ range: { season: 1, first: 2, last: 2 }, details: null }
				]
			)
		).toEqual([episode(0, 1, 'Special'), { ...episode(1, 1, 'Mine'), airedOn: '2001-01-01' }, episode(1, 2)]);
	});

	it('keeps the guide for files with several episodes', () => {
		const merged = mergeEpisodes(
			[episode(1, 1, 'One')],
			[
				{
					range: { season: 1, first: 1, last: 2 },
					details: { title: 'One / Two', overview: null, airedOn: null }
				}
			]
		);
		expect(merged.map(({ title }) => title)).toEqual(['One', 'One / Two']);
	});
});
