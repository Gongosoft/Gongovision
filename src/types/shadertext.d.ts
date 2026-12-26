export interface GLProgram {
	p: WebGLProgram;
	vsh: WebGLShader;
	fsh: WebGLShader;
	/** cached uniform locations by name (arrays lose their "[0]") */
	u: Record<string, WebGLUniformLocation | null>;
}
