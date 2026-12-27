import { describe, expect, it } from 'vite-plus/test';
import { matchThumbnails } from '@/lib/vods/thumbnails.ts';

const match = (vods: string[], thumbnails: string[]): Record<string, string> =>
	Object.fromEntries(matchThumbnails(vods, thumbnails));

describe('matchThumbnails', () => {
	it('prefers the exact name', () => {
		expect(match(['[2025-08-22] grong'], ['[2025-08-23] grong', '[2025-08-22] grong'])).toEqual({
			'[2025-08-22] grong': '[2025-08-22] grong'
		});
	});

	it('ignores punctuation that file names spell differently', () => {
		expect(
			match(
				['[2025-06-13] was it all just gongo?', '[2023-01-19] gon 1 19 23'],
				['[2025-06-13] was it all just gongo？', '[2023-03-16] gon 1⧸19⧸23']
			)
		).toEqual({
			'[2025-06-13] was it all just gongo?': '[2025-06-13] was it all just gongo？',
			'[2023-01-19] gon 1 19 23': '[2023-03-16] gon 1⧸19⧸23'
		});
	});

	it('takes the nearest later date, never an earlier or distant one', () => {
		const thumbnails = ['[2022-12-15] hi gongo', '[2025-02-22] hi gongo'];
		expect(match(['[2025-02-21] hi gongo'], thumbnails)).toEqual({
			'[2025-02-21] hi gongo': '[2025-02-22] hi gongo'
		});
		expect(match(['[2023-06-01] hi gongo'], thumbnails)).toEqual({});
	});

	it('uses each thumbnail once', () => {
		const matched = matchThumbnails(
			['[2025-03-09] shpungo', '[2025-03-08] shpungo'],
			['[2025-03-09@06-16-31] shpungo', '[2025-03-09@10-02-04] shpungo']
		);
		expect(new Set(matched.values()).size).toBe(2);
	});
});
