uniform sampler2D grain;
uniform sampler2D graphic;
uniform sampler2DShadow nearShadow;
uniform mat4 nearLight;
uniform vec4 kit[PARTS];

in vec3 place;
in vec3 facing;
in vec3 worn;
in vec2 art;
in float open;
flat in int material;
out vec4 pixel;

const int TRUNK = 0;
const float FILL = 0.75;
const vec2 BACK = vec2(0.31, 0.09);
const vec3 DOWN[3] = vec3[3](vec3(0.0, 1.0, 0.0), vec3(0.62, -0.5, 0.6), vec3(0.0, -0.9, 0.42));
const vec3 ROUND[3] = vec3[3](vec3(1.0, 0.0, 1.0), vec3(0.5, 0.9, 0.3), vec3(1.0, 0.42, 0.9));

vec3 outside(vec3 way) {
  vec3 sky = mix(vec3(0.42, 0.62, 0.9), vec3(0.02, 0.07, 0.28), smoothstep(0.0, 0.75, way.y));
  vec3 snow = mix(vec3(0.5, 0.58, 0.72), vec3(0.82, 0.86, 0.93), smoothstep(-0.9, 0.0, way.y));
  float ridge = 0.05 + 0.05 * texture(grain, vec2(atan(way.x, way.z) * 0.45, 0.3)).b;
  vec3 peaks = mix(vec3(0.16, 0.2, 0.3), vec3(0.6, 0.66, 0.78), texture(grain, way.xz * 0.7).b);
  float edge = fwidth(way.y);
  return mix(snow, mix(peaks, sky, smoothstep(-edge, edge, way.y - ridge)), smoothstep(-edge, edge, way.y + 0.02));
}

vec3 woven() {
  vec2 front = texture(grain, worn.xy * 11.0 + worn.z).rg - 0.5;
  vec2 side = texture(grain, worn.zy * 11.0 + worn.x).rg - 0.5;
  return vec3(front.r, front.g + side.g, side.r) * 0.12;
}

vec3 creased(int cut) {
  int limb = (cut + 1) / 2;
  vec3 sided = vec3(limb == 1 ? sign(worn.x) : 1.0, 1.0, 1.0);
  vec3 slope = vec3(0.0);
  for (int i = -1; i < 2; i += 2) {
    mat2x3 way = mat2x3(sided * ROUND[limb] * 1.3, sided * (DOWN[limb] * 4.6 + ROUND[limb] * 1.45 * float(i)));
    vec2 at = worn * way + float(i) * 0.19;
    vec2 wide = fwidth(at) * 256.0;
    vec3 fold = textureLod(grain, at, max(2.6, log2(max(wide.x, wide.y)))).rgb - 0.5;
    slope += way * fold.rg * clamp(fold.b * 14.0, -1.0, 1.0) * 0.27;
  }
  bool printed = cut == TRUNK && worn.z < 0.0;
  return printed ? slope * max(smoothstep(0.0, 0.05, abs(worn.y - BACK.x) - BACK.y), smoothstep(0.17, 0.21, abs(worn.x))) : slope;
}

vec3 tilted(vec3 normal, vec3 slope) {
  vec3 right = dFdx(place);
  vec3 up = dFdy(place);
  vec3 one = cross(up, normal);
  vec3 two = cross(normal, right);
  float area = dot(right, one);
  return normalize(abs(area) * normal + sign(area) * (dot(slope, dFdx(worn)) * one + dot(slope, dFdy(worn)) * two));
}

void main() {
  vec3 normal = normalize(gl_FrontFacing ? facing : -facing);
  vec3 toEye = normalize(eye - place);
  vec4 cloth = kit[material];
  float rough = cloth.a;
  int cut = material < SHIRT ? material : material - SHIRT;
  if (rough > 0.6) normal = tilted(normal, cut < CUTS ? woven() + creased(cut) : woven());
  float shade = lit(nearShadow, nearLight * vec4(place + normalize(facing) * 0.016, 1.0));
  float sunny = max(dot(normal, sun), 0.0) * shade;
  vec3 base = cloth.rgb;
  bool under = material == LEFT_BASE || material == RIGHT_BASE;
  bool behind = cut == TRUNK && worn.z < 0.0 && abs(worn.y - BACK.x) < BACK.y;
  vec4 drawn = texture(graphic, under ? vec2(art.x, art.y * 0.5 + 0.5) : vec2(0.5 - worn.x / BACK.y / 16.0, 0.25 - (worn.y - BACK.x) / BACK.y * 0.25));
  if (under || behind) base = mix(base, drawn.rgb, drawn.a);
  vec3 color = base * (FILL * ambient(normal) * mix(0.35, 1.0, open) + sunlight * sunny);
  float grazing = pow(1.0 - max(dot(normal, toEye), 0.0), 4.0);
  vec3 halfway = normalize(sun + toEye);
  float tight = exp2(mix(9.0, 2.5, rough));
  float shine = pow(max(dot(normal, halfway), 0.0), tight) * (tight + 8.0) / 60.0 * shade;
  color += sunlight * shine * mix(0.35, 0.05, rough);
  vec3 reflection = outside(reflect(-toEye, normal));
  if (material == LENS) color = mix(reflection * base * 1.7, reflection, grazing) + sunlight * shine;
  else color += reflection * mix(vec3(0.05 + 0.5 * grazing), 0.4 * base * grazing, smoothstep(0.3, 0.8, rough)) * open;
  pixel = developed(color, gl_FragCoord.xy);
}
