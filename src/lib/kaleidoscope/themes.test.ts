import { describe, expect, it } from 'vite-plus/test';
import { kaleidoscopeThemes } from '@/lib/kaleidoscope/themes.ts';
import type { Skin } from '@/lib/kaleidoscope/themes.ts';

function skin(id: string, name: string): Skin {
	return {
		id,
		name,
		author: 'Somebody',
		year: 1998,
		vars: { '--k-th': 20, '--k-tt': '#ffce9c' },
		sizes: { fill: [10, 8] },
		palette: { bg: '#422163', acc2: '#f4936a' }
	};
}

describe('kaleidoscopeThemes', () => {
	it('gives each theme its own art, sizes and colours', () => {
		const [theme] = kaleidoscopeThemes([skin('some-theme', 'Some Theme')], {
			'/src/assets/images/kaleidoscope/some-theme/tl.png': 'data:image/png;base64,AA==',
			'/src/assets/images/kaleidoscope/other/tl.png': '/assets/other.png'
		});
		expect(theme).toEqual({
			id: 'some-theme',
			name: 'Some Theme',
			family: 'kaleidoscope',
			credit: 'Somebody, 1998',
			vars: {
				'--k-th': '20',
				'--k-tt': '#ffce9c',
				'--k-tl': 'url("data:image/png;base64,AA==")',
				'--k-fillh': '8',
				'--c-bg': '#422163',
				'--c-acc2': '#f4936a'
			}
		});
	});

	it('sorts by name', () => {
		const themes = kaleidoscopeThemes([skin('b', 'Beta'), skin('a', 'Alpha')], {});
		expect(themes.map(({ id }) => id)).toEqual(['a', 'b']);
	});
});
