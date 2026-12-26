out vec4 pixel;

const float CELLS = 8.0;

float scatter(vec2 cell, float seed) {
  uvec3 mixed = uvec3(ivec3(cell, seed)) * uvec3(1597334673u, 3812015801u, 2798796415u);
  uint one = (mixed.x ^ mixed.y ^ mixed.z) * 1597334673u;
  return float(one ^ (one >> 15)) / 4294967295.0;
}

float swell(vec2 at, float period, float seed) {
  vec2 cell = floor(at);
  vec2 ease = fract(at);
  ease *= ease * (3.0 - 2.0 * ease);
  vec2 near = mod(cell, period);
  vec2 next = mod(cell + 1.0, period);
  return mix(
    mix(scatter(near, seed), scatter(vec2(next.x, near.y), seed), ease.x),
    mix(scatter(vec2(near.x, next.y), seed), scatter(next, seed), ease.x),
    ease.y
  );
}

float rough(vec2 at) {
  float sum = 0.0;
  float weight = 1.0;
  float total = 0.0;
  for (int i = 0; i < 5; i++) {
    float finer = float(1 << i);
    sum += weight * swell(at * finer, CELLS * finer, float(i));
    total += weight;
    weight *= 0.55;
  }
  return sum / total;
}

void main() {
  vec2 at = gl_FragCoord.xy / 256.0 * CELLS;
  float step = CELLS / 256.0;
  float height = rough(at);
  vec2 slope = vec2(rough(at - vec2(step, 0.0)) - rough(at + vec2(step, 0.0)), rough(at - vec2(0.0, step)) - rough(at + vec2(0.0, step)));
  pixel = vec4(0.5 + slope * 3.5, height, scatter(gl_FragCoord.xy, 9.0));
}
