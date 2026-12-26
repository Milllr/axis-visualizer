layout(location = 0) in vec4 root;
layout(location = 1) in vec2 corner;

uniform sampler2D grain;
uniform mat4 view;
uniform mat4 nearLight;
uniform mat4 stillLight;
uniform vec3 eye;
uniform vec2 tiles[TILES];
uniform float ground;
uniform vec3 reaches;
uniform vec3 shares;
uniform float time;
uniform float pixels;

out vec3 tint;
out vec3 nearAt;
out vec3 stillAt;
out float tip;
out float petal;

const vec3 PETALS[3] = vec3[3](vec3(1.0, 0.82, 0.1), vec3(0.96, 0.96, 0.92), vec3(0.93, 0.5, 0.72));

void main() {
  vec2 at = tiles[gl_InstanceID] + root.xy;
  float far = distance(at, eye.xz);
  float cut = mown(at);
  float clump = textureLod(grain, at / 3.1, 0.0).b;
  bool flower = cut < 0.2 && root.z > FLOWER && clump > 0.42 && far < 15.0;
  float order = float(gl_VertexID / 5);
  float reach = order < shares.x ? reaches.x : order < shares.y ? reaches.y : reaches.z;
  float fade = 1.0 - smoothstep(reach * 0.55, reach, far + root.w * reach * 0.15);
  float tall = mix(mix(0.2, 0.42, root.w) * mix(0.6, 1.35, clump), mix(0.045, 0.075, root.w), cut) * fade;
  if (max(abs(at.x) - 1.55, abs(at.y) - 2.6) < 0.0) tall *= 0.8;
  float turned = root.z * 6.2831853 * 7.0;
  vec2 lean = vec2(cos(turned), sin(turned)) * mix(0.35, 0.8, fract(root.w * 13.0));
  float gust = sin(time * 2.1 + at.x * 0.5 + at.y * 0.35) * 0.5 + sin(time * 4.7 + at.y * 1.9 + root.z * 6.0) * 0.25;
  lean += vec2(0.25, 0.45) * gust * (1.0 - cut) * 0.5;
  float up = corner.y;
  vec3 base = vec3(at.x, ground - fallen(at), at.y);
  vec3 place = base + vec3(lean.x, 0.0, lean.y) * tall * up * up + vec3(0.0, tall * up * (1.0 - 0.12 * dot(lean, lean) * up), 0.0);
  vec2 toEye = normalize(eye.xz - at);
  float scale = view[0].x * view[0].x + view[1].x * view[1].x + view[2].x * view[2].x;
  float wide = max(mix(0.0042, 0.0026, cut) * mix(1.0, 1.7, fract(root.z * 91.0)), 1.1 * far / pixels * 0.574) * mix(1.0, 2.2, smoothstep(4.0, 24.0, far));
  if (flower) {
    tall *= 0.95;
    wide = max(0.011, 1.6 * far / pixels * 0.574) * (corner.y > 0.5 ? 1.0 : 0.3);
    place = base + vec3(0.0, tall * (0.92 + 0.08 * up), 0.0) + vec3(0.0, (up - 0.5) * wide * 2.2, 0.0);
    if (corner.y == 1.0) place.y -= wide * 0.3;
  }
  place += vec3(-toEye.y, 0.0, toEye.x) * corner.x * wide;
  tint = turf(at, grain) * mix(0.8, 1.25, fract(root.w * 37.0));
  if (cut < 0.5) tint = mix(tint, straw * 1.1, step(0.86, fract(root.z * 53.0)) * 0.7);
  petal = flower ? 1.0 : 0.0;
  if (flower) tint = PETALS[int(clump * 23.0 + root.w * 1.4) % 3];
  tip = up;
  vec4 near = nearLight * vec4(base + vec3(0.0, tall * 0.5, 0.0), 1.0);
  vec4 still = stillLight * vec4(base + vec3(0.0, tall * 0.5, 0.0), 1.0);
  nearAt = near.xyz;
  stillAt = still.xyz;
  gl_Position = joined(view * vec4(place, 1.0));
}
