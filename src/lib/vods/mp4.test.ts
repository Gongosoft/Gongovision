import { readMP4Duration } from '@/lib/vods/mp4.ts';
import { describe, expect, it } from 'vite-plus/test';
import type { ReadRange } from '@/lib/vods/mp4.ts';

function box(type: string, body: Uint8Array): Uint8Array {
	const bytes = new Uint8Array(8 + body.length);
	new DataView(bytes.buffer).setUint32(0, bytes.length);
	bytes.set(new TextEncoder().encode(type), 4);
	bytes.set(body, 8);
	return bytes;
}

function mvhd(timescale: number, duration: number, long = false): Uint8Array {
	const body = new Uint8Array(100);
	const view = new DataView(body.buffer);
	if (long) {
		view.setUint8(0, 1);
		view.setUint32(20, timescale);
		view.setBigUint64(24, BigInt(duration));
	} else {
		view.setUint32(12, timescale);
		view.setUint32(16, duration);
	}
	return box('mvhd', body);
}

function join(...parts: Uint8Array[]): Uint8Array {
	const bytes = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
	let offset = 0;
	for (const part of parts) {
		bytes.set(part, offset);
		offset += part.length;
	}
	return bytes;
}

function reader(file: Uint8Array): { read: ReadRange; reads: number[] } {
	const reads: number[] = [];
	return {
		reads,
		read: async (start, end) => {
			reads.push(start);
			return file.slice(start, end + 1).buffer;
		}
	};
}

const ftyp = box('ftyp', new Uint8Array(24));
const mdat = box('mdat', new Uint8Array(5000));

describe('readMP4Duration', () => {
	it('reads the header in front of the video in one go', async () => {
		const file = join(ftyp, box('moov', mvhd(1000, 32_117)), mdat);
		const { read, reads } = reader(file);
		expect(await readMP4Duration(read, file.length)).toBe(32.117);
		expect(reads).toEqual([0]);
	});

	it('skips the video when the header is behind it', async () => {
		const file = join(ftyp, mdat, box('moov', mvhd(600, 6000, true)));
		const { read, reads } = reader(file);
		expect(await readMP4Duration(read, file.length)).toBe(10);
		expect(reads).toEqual([0, ftyp.length + mdat.length]);
	});

	it('gives up on anything else', async () => {
		const html = new TextEncoder().encode('<!doctype html><title>Not Found</title>');
		expect(await readMP4Duration(reader(html).read, html.length)).toBeNull();
		expect(await readMP4Duration(async () => null, 100)).toBeNull();
		const live = join(ftyp, box('moov', mvhd(1000, 0)));
		expect(await readMP4Duration(reader(live).read, live.length)).toBeNull();
	});
});
