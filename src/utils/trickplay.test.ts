import { trickplayFrame } from '@/utils/trickplay.ts';
import { describe, expect, it } from 'vite-plus/test';
import type { Trickplay } from '@/types/program.d.ts';

const trickplay: Trickplay = {
	version: 'abc',
	count: 250,
	interval: 10,
	width: 320,
	height: 180,
	columns: 10,
	rows: 10
};

describe('trickplayFrame', () => {
	it('finds the sheet and the place on it', () => {
		expect(trickplayFrame('show', trickplay, 0)).toEqual({
			url: '/r2/programs/show/trickplay-abc-0.avif',
			column: 0,
			row: 0
		});
		expect(trickplayFrame('show', trickplay, 137)).toEqual({
			url: '/r2/programs/show/trickplay-abc-1.avif',
			column: 7,
			row: 3
		});
	});

	it('stays within the frames there are', () => {
		expect(trickplayFrame('show', trickplay, 999)).toEqual(trickplayFrame('show', trickplay, 249));
		expect(trickplayFrame('show', trickplay, -5)).toEqual(trickplayFrame('show', trickplay, 0));
	});
});
