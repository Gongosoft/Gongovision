<script setup lang="ts">
import VS from '@/lib/shadertext/shaders/vertex.glsl';
import SPLIT_FS from '@/lib/shadertext/shaders/split.frag';
import LIQUID_FS from '@/lib/shadertext/shaders/liquid.frag';
import { get, useRafFn } from '@vueuse/core';
import { onMounted, onUnmounted, useTemplateRef, watch } from 'vue';
import { createProgram, finishProgram } from '@/lib/shadertext/gl.ts';
import type { GLProgram } from '@/types/shadertext.d.ts';

/*
 * Blotter's text effects without Blotter: the text is drawn to a 2D canvas only when it changes and
 * uploaded once, then a small shader animates it every frame straight onto this canvas. Blotter read
 * every frame back from the GPU, which stalled the whole page while the GPU caught up.
 */
const {
	text,
	effect = 'liquid',
	uniforms = {},
	fontFamily = 'monospace',
	fontFill = '#ffffff',
	fontSize = 42,
	outline = 0
} = defineProps<{
	text: string;
	/** chosen on mount */
	effect?: 'liquid' | 'split';
	/** the effect's settings by uniform name, over its defaults */
	uniforms?: Record<string, number>;
	fontFamily?: string;
	fontFill?: string;
	fontSize?: number;
	/** black outline width in CSS pixels, drawn on four sides like the old drop-shadow filter */
	outline?: number;
}>();

const EFFECTS = {
	liquid: { shader: LIQUID_FS, defaults: { uSpeed: 1, uVolatility: 0.15, uSeed: 0.1 } },
	split: { shader: SPLIT_FS, defaults: { uOffset: 0.05, uRotation: 45, uApplyBlur: 1, uAnimateNoise: 1 } }
};

// same box Blotter gives a line of text, so text keeps its size and position
const PAD_X = 16;
const PAD_Y = 8;
const LEADING = 1.5;

const canvas = useTemplateRef<HTMLCanvasElement>('canvas');
let gl: WebGL2RenderingContext | null = null;
let program: GLProgram | null = null;
let vao: WebGLVertexArrayObject | null = null;
let texture: WebGLTexture | null = null;
let start = 0;
let paints = 0;

/** measured the way Blotter does it, with a hidden element, so the canvas comes out the same size */
function measure(value: string): { width: number; height: number } {
	const span = document.createElement('span');
	span.textContent = value;
	Object.assign(span.style, {
		display: 'inline-block',
		fontFamily,
		fontSize: `${fontSize}px`,
		lineHeight: String(LEADING),
		padding: `${PAD_Y}px ${PAD_X}px`,
		position: 'absolute',
		visibility: 'hidden',
		whiteSpace: 'pre'
	});
	document.body.appendChild(span);
	const size = { width: span.offsetWidth, height: span.offsetHeight };
	span.remove();
	return size;
}

async function paintText(): Promise<void> {
	const paint = ++paints;
	const font = `${fontSize}px ${fontFamily}`;
	try {
		await document.fonts.load(font);
	} catch {
		/*_*/
	}

	const element = get(canvas);
	if (paint !== paints || !gl || !element) {
		return;
	}

	const value = text.toUpperCase();
	const dpr = window.devicePixelRatio || 1;
	const source = document.createElement('canvas');
	const ctx = source.getContext('2d');
	if (!ctx) {
		return;
	}

	const { width, height } = measure(value);
	source.width = Math.round(width * dpr);
	source.height = Math.round(height * dpr);

	// drawn in CSS pixels onto a backing store sized for the screen's pixel density
	ctx.scale(dpr, dpr);
	ctx.font = font;
	ctx.textBaseline = 'middle';
	const y = PAD_Y + Math.round((fontSize * LEADING) / 2);
	if (outline) {
		ctx.fillStyle = '#000';
		for (const [dx, dy] of [
			[outline, 0],
			[-outline, 0],
			[0, outline],
			[0, -outline]
		] as const) {
			ctx.fillText(value, PAD_X + dx, y + dy);
		}
	}
	ctx.fillStyle = fontFill;
	ctx.fillText(value, PAD_X, y);

	element.width = source.width;
	element.height = source.height;
	element.style.width = `${width}px`;
	element.style.height = `${height}px`;

	gl.bindTexture(gl.TEXTURE_2D, texture);
	gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
	gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
	gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
}

function draw({ timestamp }: { timestamp: number }): void {
	const element = get(canvas);
	if (!gl || !program || !element || !element.width) {
		return;
	}

	gl.viewport(0, 0, element.width, element.height);
	gl.clearColor(0, 0, 0, 0);
	gl.clear(gl.COLOR_BUFFER_BIT);
	gl.useProgram(program.p);
	gl.bindVertexArray(vao);
	gl.activeTexture(gl.TEXTURE0);
	gl.bindTexture(gl.TEXTURE_2D, texture);
	gl.uniform1i(program.u.uText ?? null, 0);
	gl.uniform2f(program.u.uResolution ?? null, element.width, element.height);
	gl.uniform1f(program.u.uTime ?? null, (timestamp - start) / 1000);
	for (const [name, value] of Object.entries({ ...EFFECTS[effect].defaults, ...uniforms })) {
		gl.uniform1f(program.u[name] ?? null, value);
	}
	gl.drawArrays(gl.TRIANGLES, 0, 3);
}

const { resume: startDrawing } = useRafFn(draw, { immediate: false });

onMounted(async () => {
	const element = get(canvas);
	gl = element?.getContext('webgl2', { antialias: false, depth: false, stencil: false }) ?? null;
	if (!gl) {
		return;
	}

	program = createProgram(gl, VS, EFFECTS[effect].shader);
	finishProgram(gl, program);
	vao = gl.createVertexArray();
	texture = gl.createTexture();
	gl.bindTexture(gl.TEXTURE_2D, texture);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

	await paintText();
	// null when it was unmounted meanwhile
	if (get(canvas)) {
		start = performance.now();
		startDrawing();
	}
});

onUnmounted(() => {
	if (gl) {
		gl.deleteTexture(texture);
		gl.deleteVertexArray(vao);
		if (program) {
			gl.deleteProgram(program.p);
			gl.deleteShader(program.vsh);
			gl.deleteShader(program.fsh);
		}
		gl.getExtension('WEBGL_lose_context')?.loseContext();
	}
	gl = null;
});

watch(
	[
		(): string => text,
		(): string => fontFamily,
		(): string => fontFill,
		(): number => fontSize,
		(): number => outline
	],
	paintText
);
</script>

<template>
	<canvas ref="canvas" class="shader-text" />
</template>

<style scoped>
.shader-text {
	display: block;
	max-width: 100%;
	max-height: 100%;
	pointer-events: none;
}
</style>
