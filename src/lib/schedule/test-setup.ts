function bytes(value: ArrayBuffer | ArrayBufferView): Uint8Array {
	return value instanceof ArrayBuffer
		? new Uint8Array(value)
		: new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
}

/** stands in for the Workers-only `crypto.subtle.timingSafeEqual`; timing doesn't matter in tests */
export function timingSafeEqual(a: ArrayBuffer | ArrayBufferView, b: ArrayBuffer | ArrayBufferView): boolean {
	const left = bytes(a);
	const right = bytes(b);
	if (left.byteLength !== right.byteLength) {
		throw new TypeError('Input buffers must have the same byte length');
	}
	return left.every((byte, index) => byte === right[index]);
}

if (!('timingSafeEqual' in crypto.subtle)) {
	Object.assign(crypto.subtle, { timingSafeEqual });
}
