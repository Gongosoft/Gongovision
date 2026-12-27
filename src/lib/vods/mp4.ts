/** Bytes `start` up to and including `end` of a file, or null when they can't be had. */
export type ReadRange = (start: number, end: number) => Promise<ArrayBuffer | null>;

/** Enough for every header needed at one spot, so most files take two or three reads. */
const CHUNK = 1024;
/** `mvhd` with 64-bit times, up to and including its duration */
const HEADER = 40;
const MAX_BOXES = 32;

/**
 * An MP4's length in seconds, from its `moov.mvhd` header.
 *
 * An MP4 is a list of boxes that start with their size, so the header is found by skipping from box to
 * box. It is often behind the video itself, and these files are gigabytes: hence ranges.
 */
export async function readMP4Duration(read: ReadRange, size: number): Promise<number | null> {
	let chunk = new DataView(new ArrayBuffer(0));
	let chunkStart = 0;
	let offset = 0;

	for (let box = 0; box < MAX_BOXES && offset + 8 <= size; box += 1) {
		if (offset < chunkStart || Math.min(offset + HEADER, size) > chunkStart + chunk.byteLength) {
			// eslint-disable-next-line no-await-in-loop -- where to read next is in what was read
			const bytes = await read(offset, Math.min(offset + CHUNK, size) - 1);
			if (!bytes || bytes.byteLength < 8) {
				return null;
			}
			chunk = new DataView(bytes);
			chunkStart = offset;
		}
		const at = offset - chunkStart;
		const type = String.fromCodePoint(...new Uint8Array(chunk.buffer, at + 4, 4));

		if (type === 'mvhd') {
			if (at + HEADER > chunk.byteLength) {
				return null;
			}
			const long = chunk.getUint8(at + 8) === 1;
			const timescale = chunk.getUint32(at + (long ? 28 : 20));
			const duration = long ? Number(chunk.getBigUint64(at + 32)) : chunk.getUint32(at + 24);
			return timescale > 0 && duration > 0 ? duration / timescale : null;
		}
		if (type === 'moov') {
			// into it, instead of past it
			offset += 8;
			continue;
		}
		const short = chunk.getUint32(at);
		// 1 says that the size didn't fit and comes after the type
		const length = short === 1 && at + 16 <= chunk.byteLength ? Number(chunk.getBigUint64(at + 8)) : short;
		if (length < 8) {
			return null;
		}
		offset += length;
	}
	return null;
}
