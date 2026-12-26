uniform vec3 sun;
uniform vec3 sunlight;
uniform vec3 skylight;
uniform vec3 bounce;
uniform vec3 haze;
uniform vec3 eye;

vec3 ambient(vec3 normal) {
  return mix(bounce, skylight, smoothstep(-0.9, 0.7, normal.y));
}

vec4 developed(vec3 light, vec2 pixel) {
  vec3 soft = mix(light, 0.78 + 0.22 * (1.0 - exp((0.78 - light) / 0.22)), step(0.78, light));
  vec3 screen = mix(soft * 12.92, 1.055 * pow(max(soft, 0.0031308), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, soft));
  float noise = fract(52.9829189 * fract(dot(pixel, vec2(0.06711056, 0.00583715))));
  return vec4(screen + (noise - 0.5) / 255.0, 1.0);
}

float lit(sampler2DShadow map, vec4 place) {
  if (any(greaterThan(abs(place.xyz), vec3(0.998)))) return 1.0;
  vec3 at = place.xyz * 0.5 + 0.5;
  vec2 texel = 0.95 / vec2(textureSize(map, 0));
  float sum = 0.0;
  for (int i = 0; i < 4; i++) sum += texture(map, vec3(at.xy + (vec2(i & 1, i >> 1) * 2.0 - 1.0) * texel, at.z));
  return sum / 4.0;
}
