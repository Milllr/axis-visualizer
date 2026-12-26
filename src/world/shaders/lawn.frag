uniform sampler2D grain;
uniform sampler2DShadow nearShadow;
uniform sampler2DShadow stillShadow;
uniform mat4 nearLight;
uniform mat4 stillLight;

in vec3 place;
out vec4 pixel;

void main() {
  vec3 away = eye - place;
  float distance = length(away);
  vec2 blade = texture(grain, place.xz * vec2(1.9, 0.7)).rg - 0.5;
  vec2 clump = texture(grain, place.zx * 0.31).rg - 0.5;
  float near = 1.0 - smoothstep(5.0, 46.0, distance);
  vec3 normal = normalize(vec3(blade.x * near + clump.x, 1.0, blade.y * near + clump.y));
  float shade = min(lit(nearShadow, nearLight * vec4(place, 1.0)), lit(stillShadow, stillLight * vec4(place, 1.0)));
  float sunny = max(dot(normal, sun), 0.0) * shade;
  float grown = smoothstep(14.0, 32.0, distance);
  float depth = mix(0.6, 1.0, grown) + (texture(grain, place.xz * 2.6).b - 0.5) * 0.5 * near;
  vec3 color = turf(place.xz, grain) * depth * (skylight * 1.05 + sunlight * mix(sunny * 1.25, shade * 0.98, grown));
  color = mix(color, haze, 1.0 - exp(-distance * 0.0011));
  pixel = developed(color, gl_FragCoord.xy);
}
