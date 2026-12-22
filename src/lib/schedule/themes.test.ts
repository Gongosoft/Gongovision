import { describe, expect, it } from 'vite-plus/test';
import {
	BUILT_IN_THEMES,
	nextTheme,
	parseThemeIndex,
	skinImageUrls,
	skinVars,
	themeCredit
} from '@/lib/schedule/themes.ts';
import type { GuideTheme, Skin } from '@/lib/schedule/themes.ts';

const skin: Skin = {
	images: { '--k-tl': 'tl.png', '--k-frame': 'frame.png', '--k-fill': 'fill.png', '--k-evil': '../x.png' },
	vars: {
		'--k-th': 20,
		'--k-fs': '20 48 5 4',
		'--k-tt': '#ffce9c',
		'--k-sh': '2px 2px 0 #000',
		'--k-bad': 'red;}body{x:y'
	},
	sizes: { fill: [10, 8] },
	palette: {
		desk: '#876fa9',
		bg: '#422163',
		text: '#ffcc99',
		muted: '#aa8dc2',
		label: '#bf84ee',
		acc1: '#cc80d2',
		acc2: '#f4936a',
		acc3: '#ffaf18',
		amber: '#ffbf56',
		red: 'url(x)',
		line: '#6e4494'
	}
};

describe('parseThemeIndex', () => {
	it('keeps entries that look right', () => {
		const themes = parseThemeIndex([
			{ id: 'royalty', name: 'Royalty', author: 'Gwendolyn', year: 2001 },
			{ id: 'no-author', name: 'No Author' },
			{ id: '../up', name: 'Bad id' },
			{ id: 'no-name' },
			null
		]);
		expect(themes).toEqual([
			{ id: 'royalty', name: 'Royalty', author: 'Gwendolyn', family: 'kaleidoscope' },
			{ id: 'no-author', name: 'No Author', author: '', family: 'kaleidoscope' }
		]);
	});

	it('gives nothing for anything but a list', () => {
		expect(parseThemeIndex({ themes: [] })).toEqual([]);
		expect(parseThemeIndex(null)).toEqual([]);
	});
});

describe('nextTheme', () => {
	const themes: GuideTheme[] = [
		...BUILT_IN_THEMES,
		{ id: 'royalty', name: 'Royalty', author: '', family: 'kaleidoscope' }
	];

	it('steps through the list and wraps round', () => {
		expect(nextTheme(themes, 'classic')?.id).toBe('gongo-dusk');
		expect(nextTheme(themes, 'gongo-dusk')?.id).toBe('gongo');
		expect(nextTheme(themes, 'gongo')?.id).toBe('royalty');
		expect(nextTheme(themes, 'royalty')?.id).toBe('classic');
	});

	it('starts from the first theme when the current one is gone', () => {
		expect(nextTheme(themes, 'removed')?.id).toBe('classic');
	});
});

describe('themeCredit', () => {
	it('names the author when there is one', () => {
		expect(themeCredit({ id: 'royalty', name: 'Royalty', author: 'Gwendolyn', family: 'kaleidoscope' })).toBe(
			'Theme: Royalty by Gwendolyn (click for the next one)'
		);
		expect(themeCredit(BUILT_IN_THEMES[0]!)).toBe('Theme: Gongo classic (click for the next one)');
	});
});

describe('skin files', () => {
	it('lists each image once, from the theme folder', () => {
		expect(skinImageUrls('royalty', skin)).toEqual([
			'/r2/guide-themes/royalty/tl.png',
			'/r2/guide-themes/royalty/frame.png',
			'/r2/guide-themes/royalty/fill.png'
		]);
	});

	it('turns a skin into CSS variables, dropping anything that could inject CSS', () => {
		const vars = skinVars('royalty', skin);
		expect(vars).toMatchObject({
			'--k-tl': 'url("/r2/guide-themes/royalty/tl.png")',
			'--k-th': '20',
			'--k-fs': '20 48 5 4',
			'--k-tt': '#ffce9c',
			'--k-sh': '2px 2px 0 #000',
			'--k-fillh': '8',
			'--c-bg': '#422163',
			'--c-acc2': '#f4936a'
		});
		expect(vars).not.toHaveProperty('--k-evil');
		expect(vars).not.toHaveProperty('--k-bad');
		expect(vars).not.toHaveProperty('--c-red');
	});
});
