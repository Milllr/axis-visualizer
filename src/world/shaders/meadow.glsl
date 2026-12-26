uniform vec3 grass;
uniform vec3 straw;
uniform vec2 brow;

float mown(vec2 at) {
  vec2 from = max(abs(at) - vec2(1.6, 2.6), 0.0);
  return 1.0 - smoothstep(5.2, 6.4, length(from));
}

float fallen(vec2 at) {
  float past = max(0.0, length(at) - brow.x);
  return brow.y * past * past;
}

vec3 turf(vec2 at, sampler2D noise) {
  float wide = texture(noise, at / 23.0).b;
  float fine = texture(noise, at / 5.0 + 0.4).b;
  vec3 tint = mix(grass * vec3(0.72, 0.86, 0.7), mix(grass, straw, 0.45), smoothstep(0.32, 0.72, wide * 0.65 + fine * 0.35));
  float stripe = smoothstep(-0.12, 0.12, sin(at.x * 3.1415927 / 1.1));
  return tint * mix(1.0, mix(0.86, 1.12, stripe), mown(at));
}
