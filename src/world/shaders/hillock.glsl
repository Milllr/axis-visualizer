uniform vec2 moves;
uniform vec2 overs;
uniform float border;
uniform float shoulder;
uniform float rider;

vec4 joined(vec4 at) {
  float across = at.x / max(at.w, 0.1);
  float behind = at.w - rider;
  float reach = mix(AT_SKIS, shoulder, smoothstep(0.0, float(AROUND), behind));
  vec2 near = 1.0 - smoothstep(vec2(AT_EDGE), vec2(reach), vec2(1.0 + across, border - across));
  at.y += dot(moves * smoothstep(vec2(0.0), overs, vec2(behind)), near) * at.w;
  return at;
}
