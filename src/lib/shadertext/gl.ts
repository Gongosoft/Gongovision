import type { GLProgram } from '@/types/shadertext.d.ts';

export function createProgram(gl: WebGL2RenderingContext, vertexSrc: string, fragmentSrc: string): GLProgram {
	const p = gl.createProgram();
	const vsh = gl.createShader(gl.VERTEX_SHADER)!;
	const fsh = gl.createShader(gl.FRAGMENT_SHADER)!;
	gl.shaderSource(vsh, vertexSrc);
	gl.compileShader(vsh);
	gl.shaderSource(fsh, fragmentSrc);
	gl.compileShader(fsh);
	gl.attachShader(p, vsh);
	gl.attachShader(p, fsh);
	gl.linkProgram(p);
	return { p, vsh, fsh, u: {} };
}

export function finishProgram(gl: WebGL2RenderingContext, prog: GLProgram): void {
	if (!gl.getProgramParameter(prog.p, gl.LINK_STATUS)) {
		const log = gl.getShaderInfoLog(prog.fsh) || gl.getShaderInfoLog(prog.vsh) || gl.getProgramInfoLog(prog.p);
		throw new Error(log || (gl.isContextLost() ? 'WebGL context lost' : 'shader link failed'));
	}
	const count = gl.getProgramParameter(prog.p, gl.ACTIVE_UNIFORMS) as number;
	for (let i = 0; i < count; i++) {
		const info = gl.getActiveUniform(prog.p, i);
		if (info) {
			prog.u[info.name.replace(/\[0\]$/, '')] = gl.getUniformLocation(prog.p, info.name);
		}
	}
}
