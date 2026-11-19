#version 300 es
precision highp float;

#include ../../gongoizer/shaders/noise.glsl;

uniform sampler2D uText;
uniform vec2 uResolution;
uniform float uTime;
uniform float uSpeed;
uniform float uVolatility;
uniform float uSeed;

out vec4 outColor;

// Blotter's liquid distort: each pixel samples the text from a spot nudged by slowly drifting 3D noise
void main() {
	vec2 uv = gl_FragCoord.xy / uResolution;
	uv += snoise(vec3(uv, uSeed + uTime * uSpeed)) * uVolatility;
	bool outside = any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)));
	outColor = outside ? vec4(0.0) : texture(uText, uv);
}
