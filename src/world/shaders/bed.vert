layout(location = 0) in vec3 at;
layout(location = 1) in vec3 normal;
layout(location = 2) in float kind;

uniform mat4 view;
uniform vec3 sunk;

out vec3 place;
out vec3 facing;
flat out int part;

const vec2 HALF = vec2(BED_ACROSS, BED_ALONG);

float dip(vec2 where) {
  vec2 off = where - sunk.xz;
  float share = length(off / (HALF - abs(sunk.xz) * sign(off * sunk.xz)));
  float edge = max(abs(where.x) / HALF.x, abs(where.y) / HALF.y);
  return sunk.y * max(0.0, 1.0 - sqrt(share * share + 0.035) / 1.0173) * (1.0 - smoothstep(0.86, 1.0, edge));
}

void main() {
  part = int(kind + 0.5);
  place = at;
  facing = normal;
  if (part == 0) {
    place.y -= dip(at.xz);
    float across = dip(at.xz + vec2(0.04, 0.0)) - dip(at.xz - vec2(0.04, 0.0));
    float along = dip(at.xz + vec2(0.0, 0.04)) - dip(at.xz - vec2(0.0, 0.04));
    facing = normalize(vec3(across / 0.08, 1.0, along / 0.08));
  }
  gl_Position = view * vec4(place, 1.0);
}
