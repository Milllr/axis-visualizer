uniform sampler2D grain;
uniform sampler2DShadow nearShadow;
uniform sampler2DShadow stillShadow;
uniform mat4 nearLight;
uniform mat4 stillLight;
uniform vec3 dye;
uniform vec2 jump;
uniform bool cut;
uniform vec4 pane;
uniform vec2 starts;
uniform vec2 crest;
uniform vec2 slope;
uniform vec2 curve;
uniform vec2 level;
uniform vec2 tilt;

in vec3 place;
in vec3 facing;
out vec4 pixel;

const vec3 HOLLOW = vec3(0.74, 0.83, 0.94);
const float ROUGH = 0.66;

float band(float value, float middle, float halfWidth) {
  float soft = fwidth(value);
  return 1.0 - smoothstep(halfWidth - soft, halfWidth + soft, abs(value - middle));
}

float sprayed(float line, vec2 at) {
  vec2 right = dFdx(at);
  vec2 up = dFdy(at);
  if (line == 0.0) return 0.0;
  return line * smoothstep(0.3, 0.52, textureGrad(grain, at * 0.7, right * 0.7, up * 0.7).b * 0.55 + textureGrad(grain, at * 3.3, right * 3.3, up * 3.3).b * 0.45);
}

float sparkle(vec3 toEye, float distance) {
  mat2 dot_ = mat2(dFdx(place.xz), dFdy(place.xz));
  float cell = exp2(ceil(log2(3.0 * max(length(dot_[0]), length(dot_[1])))));
  vec2 at = place.xz / cell;
  vec4 crystal = texelFetch(grain, ivec2(floor(at)) & 255, 0);
  float flash = fract(dot(crystal, vec4(0.371, 0.713, 0.137, 1.0)) + dot(normalize(sun + toEye), vec3(0.31, 0.17, 0.23)));
  float off = length(inverse(dot_) * (fract(at) - 0.5) * cell);
  return smoothstep(0.996, 1.0, flash) * (1.0 - smoothstep(0.7, 1.6, off)) * (1.0 - smoothstep(4.0, 38.0, distance));
}

void main() {
  vec3 away = eye - place;
  float distance = length(away);
  vec3 toEye = away / distance;
  float table = jump.x;
  float foot = jump.y;
  float half_ = mix(FOOT_HALF_WIDTH, LIP_HALF_WIDTH, clamp((place.z - foot) / -foot, 0.0, 1.0));
  float x = place.x;
  float z = place.z;

  float along = x + z;
  vec4 wide = texture(grain, cut ? vec2(along * 0.05, place.y * 0.9) : place.xz / 13.0);
  vec4 fine = texture(grain, cut ? vec2(along * 1.1 - place.y * 0.75, along * 0.24 + place.y * 0.35) : place.xz / 1.9);
  float near = 1.0 - smoothstep(6.0, 60.0, distance);
  float groomed = cut ? 0.0 : 1.0 - smoothstep(7.4, 8.4, abs(x));
  float cord = x * 210.0 + 5.0 * wide.r;
  float ridges = groomed * (1.0 - smoothstep(0.5, 2.0, fwidth(cord))) * smoothstep(0.36, 0.66, wide.b * 0.6 + fine.g * 0.4);
  vec2 bump = (wide.rg - 0.5) * (cut ? vec2(0.14, 0.4) : vec2(mix(0.5, 0.12, groomed))) + (fine.rg - 0.5) * (cut ? 0.12 : mix(0.32, 0.14, groomed)) * near;
  bump.x += ridges * 0.16 * cos(cord);
  vec3 normal = normalize(facing + (cut ? vec3(bump.x * abs(facing.z), bump.y, bump.x * abs(facing.x)) : vec3(bump.x, 0.0, bump.y)));
  float hollow = 1.0 - (cut ? smoothstep(0.1, 0.9, wide.b * 0.55 + fine.b * 0.45) : smoothstep(0.3, 0.62, fine.b));
  float steep = cut ? 1.0 - smoothstep(0.5, 0.95, facing.y) : 0.0;
  vec3 open = mix(vec3(0.95), HOLLOW, 0.5 * hollow * (1.0 - smoothstep(5.0, 22.0, distance)));
  vec3 packed = mix(open, mix(vec3(0.92), HOLLOW * 0.94, hollow), steep);

  vec2 at = 2.0 * (gl_FragCoord.xy - pane.xy) / pane.zw - 1.0;
  vec2 past = (at.x - starts) * vec2(-1.0, 1.0);
  vec2 shared = max(1.0 - abs(starts), 0.001);
  vec2 parting = smoothstep(-shared, vec2(0.0), past);

  float sunny = max((dot(normal, sun) + 0.12) / 1.12, 0.0);
  float under = mix(lit(nearShadow, nearLight * vec4(place + facing * 0.012, 1.0)), 1.0, max(parting.x, parting.y));
  float shade = min(under, lit(stillShadow, stillLight * vec4(place + facing * 0.05, 1.0)));
  vec3 color = (ambient(normal) + sunlight * sunny * shade * mix(1.0, ROUGH, steep)) * packed;

  float onRamp = step(foot, z) * step(z, 0.02);
  float sides = band(abs(x), half_ - 0.16, 0.11) * onRamp;
  float lip = band(z, -0.18, 0.15) * step(abs(x), half_);
  float knuckle = band(z, table, 0.13) * step(abs(x), 6.0);
  float middle = band(x, 0.0, 0.05) * step(0.45, fract(z / 1.6)) * step(z, table + 34.0) * step(foot, z);
  float runs = band(abs(x), 5.0, 0.07) * step(table, z) * step(z, table + 40.0);
  float line = cut ? smoothstep(-0.2, -0.07, place.y) * step(0.5, facing.z) : min(sides + lip + knuckle + 0.8 * middle + 0.8 * runs, 1.0);
  float painted = cut ? line * mix(0.55, 0.9, fine.g) : sprayed(line, place.xz);
  color *= mix(vec3(1.0), dye, painted * 0.85);

  if (!cut) color += sunlight * sparkle(toEye, distance) * shade * 5.0 * (1.0 - painted);
  color = mix(color, haze, 1.0 - exp(-distance * 0.0022));
  vec2 horizon = level + past * tilt;
  vec2 rounded = max(crest + past * (slope - past * curve), horizon);
  vec2 over = step(0.0, past) * clamp(0.5 * (at.y - rounded) * pane.w + 0.5, 0.0, 1.0);
  float melted = smoothstep(0.0, shared.y, past.y) * (1.0 - smoothstep(-0.04, 0.0, at.y - horizon.y));
  pixel = developed(color, gl_FragCoord.xy) * (1.0 - max(max(over.x, over.y), melted));
}
