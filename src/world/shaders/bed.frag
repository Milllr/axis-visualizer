uniform sampler2DShadow nearShadow;
uniform sampler2DShadow stillShadow;
uniform mat4 nearLight;
uniform mat4 stillLight;
uniform vec3 mat;
uniform vec3 pads;
uniform vec3 pipe;
uniform vec3 tape;

in vec3 place;
in vec3 facing;
flat in int part;
out vec4 pixel;

float taped(float value, float halfWidth) {
  float soft = fwidth(value);
  return 1.0 - smoothstep(halfWidth - soft, halfWidth + soft, abs(value));
}

void main() {
  vec3 toEye = normalize(eye - place);
  vec3 normal = normalize(facing);
  bool under = part == 0 && !gl_FrontFacing;
  if (dot(normal, toEye) < 0.0 && part != 0) normal = -normal;
  if (under) normal = -normal;
  float shade = lit(nearShadow, nearLight * vec4(place + normal * 0.014, 1.0));
  if (part == 2) shade *= lit(stillShadow, stillLight * vec4(place + sun * 0.05, 1.0));
  if (under) shade = 0.0;
  vec3 base = part == 0 ? mat : part == 1 ? pads : pipe;
  if (part == 0) {
    float cross_ = max(taped(place.x, 0.022) * step(abs(place.z), 0.36), taped(place.z, 0.022) * step(abs(place.x), 0.36));
    float box = max(taped(abs(place.x) - 0.54, 0.022) * step(abs(place.z), 1.1), taped(abs(place.z) - 1.08, 0.022) * step(abs(place.x), 0.56));
    base = mix(base, tape, max(cross_, box) * float(!under));
  }
  float sunny = max(dot(normal, sun), 0.0) * shade;
  float tight = part == 2 ? 90.0 : part == 1 ? 26.0 : 9.0;
  float shine = pow(max(dot(normal, normalize(sun + toEye)), 0.0), tight) * shade * (part == 2 ? 1.2 : 0.16);
  float grazing = pow(1.0 - max(dot(normal, toEye), 0.0), 5.0);
  vec3 color = base * (ambient(normal) * (under ? 0.45 : 1.0) + sunlight * sunny) + sunlight * shine + skylight * grazing * (part == 0 ? 0.12 : 0.3) * float(!under);
  pixel = developed(color, gl_FragCoord.xy);
}
