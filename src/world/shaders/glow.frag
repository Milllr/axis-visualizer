uniform sampler2D from;
uniform vec2 size;
uniform vec2 sunAt;
uniform float reach;

out vec4 pixel;

void main() {
  vec3 spill = texture(from, gl_FragCoord.xy / size).rgb * vec3(0.3, 0.34, 0.4);
  float far = distance(gl_FragCoord.xy, sunAt) / reach;
  float disc = 1.0 - smoothstep(0.024, 0.035, far);
  float glare = 0.5 * exp(-far * 5.0) + 0.28 * exp(-far * 1.7);
  pixel = vec4(spill + vec3(1.0, 0.95, 0.84) * (disc + glare), 0.0);
}
