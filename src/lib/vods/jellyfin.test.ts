import { describe, expect, it } from 'vite-plus/test';
import { aliasesOf, folderSlug, nfoFromLibrary, parseCollection, parseNFO } from '@/lib/vods/jellyfin.ts';

const collectionXML = (paths: string[]): string =>
	`\uFEFF<?xml version="1.0"?><Item><CollectionItems>${paths
		.map((path) => `<CollectionItem><Path>${path}</Path></CollectionItem>`)
		.join('')}</CollectionItems></Item>`;

describe('parseCollection', () => {
	it('reads the paths, also when there is only one', () => {
		expect(parseCollection(collectionXML(['/a &amp; b (1993)']))).toEqual(['/a & b (1993)']);
		expect(parseCollection(collectionXML(['/a', '/b']))).toEqual(['/a', '/b']);
		expect(parseCollection('<Item></Item>')).toEqual([]);
	});
});

describe('parseNFO', () => {
	it('keeps numeric titles as text and drops markup from the plot', () => {
		const nfo = parseNFO(
			'<?xml version="1.0"?><movie><title>1984</title><year>1984</year><runtime>60</runtime><plot>One.&lt;br&gt;&lt;b&gt;Two&lt;/b&gt;</plot><art><poster>/p.jpg</poster></art></movie>'
		);
		expect(nfo).toEqual({
			kind: 'Cinemas',
			title: '1984',
			originalTitle: null,
			year: 1984,
			plot: 'One.\nTwo',
			runtimeMin: 60,
			genres: [],
			keywords: [],
			poster: '/p.jpg'
		});
	});

	it('reads the kind, and tidies genres and tags', () => {
		const nfo = parseNFO(
			'<tvshow><genre>Sci-Fi &amp; Fantasy</genre><genre>Fantasy</genre><genre>gongo</genre><tag>hidden</tag><tag>vhs</tag></tvshow>'
		);
		expect(nfo).toMatchObject({ kind: 'Series', genres: ['Science Fiction', 'Fantasy'], keywords: ['vhs'] });
		expect(parseNFO('<musicvideo></musicvideo>').kind).toBe('Music Video');
	});
});

describe('folderSlug', () => {
	it('is ASCII, with the year', () => {
		expect(folderSlug('Do They Know It’s Christmas? (1984)')).toBe('do-they-know-its-christmas-1984');
		expect(folderSlug('Opéra Imaginaire (1993)')).toBe('opera-imaginaire-1993');
		expect(folderSlug('No Year')).toBe('no-year');
	});

	it('gives up on names without any ASCII', () => {
		expect(folderSlug('東脳 (1994)')).toBeNull();
	});
});

describe('aliasesOf', () => {
	it('leaves out names that are the same but for punctuation or a year', () => {
		expect(aliasesOf('X-Play', ['Xplay', 'X Play (2003)', null, 'Extended Play', 'Extended Play!'])).toEqual([
			'Extended Play'
		]);
	});
});

describe('nfoFromLibrary', () => {
	it('stands in for a missing .nfo', () => {
		expect(
			nfoFromLibrary({
				Type: 'MediaBrowser.Controller.Entities.Movies.Movie',
				Name: 'Televoid',
				OriginalTitle: 'Televoid',
				ProductionYear: 1997,
				Overview: 'There never seems to be<br>anything good on',
				RunTimeTicks: 34_794_430_000,
				Genres: 'Animation|Sci-Fi',
				Tags: 'gongo|cgi',
				Poster: '/config/metadata/library/f9/poster.jpg'
			})
		).toEqual({
			kind: 'Cinemas',
			title: 'Televoid',
			originalTitle: 'Televoid',
			year: 1997,
			plot: 'There never seems to be\nanything good on',
			runtimeMin: 58,
			genres: ['Animation', 'Science Fiction'],
			keywords: ['cgi'],
			poster: '/config/metadata/library/f9/poster.jpg'
		});
	});
});
