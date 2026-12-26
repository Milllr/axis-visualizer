uniform sampler2D from;
uniform vec2 size;
uniform vec3 tint;
uniform float strength;

out vec4 pixel;

const vec3 GREY = vec3(0.213, 0.715, 0.072);
const float VIVID = 1.5;

void main() {
  vec4 behind = texture(from, gl_FragCoord.xy / size);
  behind.rgb = clamp(mix(vec3(dot(behind.rgb, GREY)), behind.rgb, VIVID), 0.0, behind.a);
  pixel = mix(behind, vec4(tint, 1.0), strength);
}
