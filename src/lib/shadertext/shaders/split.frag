#version 300 es
precision highp float;

#define PI 3.14159265359
#define MAX_STEPS 200

uniform sampler2D uText;
uniform vec2 uResolution;
uniform float uTime;
uniform float uOffset;
uniform float uRotation;
uniform float uApplyBlur;
uniform float uAnimateNoise;

out vec4 outColor;

vec4 textTexture(vec2 uv) {
	bool outside = any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)));
	return outside ? vec4(0.0) : texture(uText, uv);
}

float random(vec2 co) {
	return fract(sin(dot(co, vec2(12.9898, 78.233))) * 43758.5453);
}

vec2 offsetsAtDistance(float distance, float degrees) {
	float angle = atan(tan(mod(degrees, 360.0) * PI / 180.0));
	return distance * vec2(cos(angle), sin(angle));
}

bool facesRight(float degrees) {
	return degrees <= 90.0 || degrees >= 270.0;
}

float noiseAt(vec2 uv) {
	float width = 3.0;
	float modifier = uAnimateNoise > 0.0 ? sin(uTime) : 1.0;
	vec2 cell = floor((uv * uResolution) / width) * width + width / 2.0;
	return random(cell / uResolution * modifier) * 0.125;
}

vec4 motionBlur(vec2 uv, vec2 blurOffset, float maxOffset) {
	vec4 result = textTexture(uv);
	float steps = 0.0;
	// every other step, the gaps are hidden by the noise
	for (int i = 1; i <= MAX_STEPS; i += 2) {
		if (float(i) > maxOffset) {
			break;
		}
		steps += 1.0;
		// starts half a blur behind, so the blur doesn't shove the text sideways
		vec2 offset = (blurOffset / 2.0) - (blurOffset * (float(i) / maxOffset));
		result += textTexture(uv + offset / uResolution);
	}
	if (maxOffset >= 1.0) {
		result /= steps;
		result.a -= noiseAt(uv) * (1.0 - result.a);
	}
	return result;
}

vec3 overWhite(vec4 top) {
	if (top.a >= 1.0) {
		return top.rgb;
	}
	if (top.a <= 0.0) {
		return vec3(1.0);
	}
	return top.rgb * top.a + (1.0 - top.a);
}

// Blotter's channel split: red, green and blue are pushed apart along uRotation and
// motion blurred, with blocky noise eating into the blur
void main() {
	vec2 uv = gl_FragCoord.xy / uResolution;
	float offset = min(float(MAX_STEPS), uResolution.y * uOffset);
	float degrees = float(int(uRotation * 100.0)) / 100.0;

	vec2 blurOffset = offsetsAtDistance(offset, degrees) * (facesRight(degrees) ? -1.0 : 1.0);
	vec2 k = offsetsAtDistance(offset, uRotation) / uResolution * (facesRight(uRotation) ? 1.0 : -1.0);

	vec4 r = uApplyBlur > 0.0 ? motionBlur(uv + k, blurOffset, offset) : textTexture(uv + k);
	vec4 g = uApplyBlur > 0.0 ? motionBlur(uv, blurOffset, offset) : textTexture(uv);
	vec4 b = uApplyBlur > 0.0 ? motionBlur(uv - k, blurOffset, offset) : textTexture(uv - k);

	float alpha = clamp(r.a + g.a + b.a, 0.0, 1.0);
	vec3 color = vec3(overWhite(r).r, overWhite(g).g, overWhite(b).b);
	outColor = vec4(color * alpha, alpha);
}
