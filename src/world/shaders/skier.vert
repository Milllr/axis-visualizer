layout(location = 0) in vec3 at;
layout(location = 1) in vec3 normal;
layout(location = 2) in vec2 surface;
layout(location = 3) in uvec4 bones;
layout(location = 4) in vec4 weights;
layout(location = 5) in vec2 print;

layout(std140) uniform Poses {
  vec4 pose[EACH * MOST];
};
uniform mat4 view;

out vec3 place;
out vec3 facing;
out vec3 worn;
out vec2 art;
out float open;
flat out int material;

void main() {
  int own = gl_InstanceID * EACH;
  vec4 leading = pose[own + int(bones.x) * 2];
  vec4 real = vec4(0.0);
  vec4 dual = vec4(0.0);
  for (int i = 0; i < 4; i++) {
    int each = own + int(bones[i]) * 2;
    float weight = weights[i] * (dot(pose[each], leading) < 0.0 ? -1.0 : 1.0);
    real += pose[each] * weight;
    dual += pose[each + 1] * weight;
  }
  float size = length(real);
  real /= size;
  dual /= size;
  vec3 point = at / 16384.0;
  place = point + 2.0 * cross(real.xyz, cross(real.xyz, point) + real.w * point) + 2.0 * (real.w * dual.xyz - dual.w * real.xyz + cross(real.xyz, dual.xyz));
  facing = normal + 2.0 * cross(real.xyz, cross(real.xyz, normal) + real.w * normal);
  worn = point;
  art = print;
  open = surface.x / 255.0;
  material = int(surface.y);
  if (material >= FIRST_OF_SKI && material <= LAST_OF_SKI) {
    place.y += pose[own + BONES * 2 + 1].w * pow(art.x - 0.51, 2.0);
  } else {
    vec4 centre = pose[own + BONES * 2];
    vec3 spin = pose[own + BONES * 2 + 1].xyz;
    vec3 speed = pose[own + BONES * 2 + 2].xyz;
    vec3 flung = -cross(spin, cross(spin, place - centre.xyz)) * 0.0016 - speed * length(speed) * 0.00022;
    vec3 outward = facing * (1.0 - 2.0 * print.y);
    flung -= outward * min(dot(flung, outward), 0.0);
    float hard = length(flung);
    float flap = sin(centre.w * 61.0 + worn.y * 31.0 + worn.x * 23.0) * sin(centre.w * 37.0 + worn.z * 29.0);
    place += (flung / max(hard, 1e-5) * min(hard, 0.05) + outward * (flap * min(hard, 0.04) * 0.35 + 0.3 * min(hard, 0.05))) * print.x;
  }
  gl_Position = view * vec4(place, 1.0);
}
