import trickplays from '@/assets/images/programs/trickplay.json';
import type { Trickplay } from '@/types/program.d.ts';

export interface TrickplayFrame {
	/** the sheet the frame is on */
	url: string;
	column: number;
	row: number;
}

export function programTrickplay(slug: string): Trickplay | null {
	return (trickplays as Record<string, Trickplay>)[slug] ?? null;
}

export function trickplayFrame(path: string, trickplay: Trickplay, index: number): TrickplayFrame {
	const { version, count, columns, rows } = trickplay;
	const frame = Math.min(Math.max(Math.floor(index), 0), count - 1);
	const perSheet = columns * rows;
	return {
		url: `/r2/programs/${path}/trickplay-${version}-${Math.floor(frame / perSheet)}.avif`,
		column: frame % columns,
		row: Math.floor((frame % perSheet) / columns)
	};
}
