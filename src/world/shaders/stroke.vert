uniform sampler2D strokes;
uniform mat4 view;
uniform int row;
uniform int count;
uniform vec2 pixels;

out float along;
out float across;
out vec3 middle;

vec2 onScreen(vec4 point) {
  return point.xy / max(point.w, 0.01) * pixels;
}

void main() {
  int i = gl_VertexID / 2;
  vec4 here = texelFetch(strokes, ivec2(i, row), 0);
  vec4 before = view * vec4(texelFetch(strokes, ivec2(max(i - 1, 0), row), 0).xyz, 1.0);
  vec4 after = view * vec4(texelFetch(strokes, ivec2(min(i + 1, count - 1), row), 0).xyz, 1.0);
  vec4 point = view * vec4(here.xyz, 1.0);
  vec2 ahead = onScreen(after) - onScreen(before);
  vec2 side = normalize(vec2(-ahead.y, ahead.x) + vec2(1e-6, 0.0));
  float tall = length(vec3(view[0][1], view[1][1], view[2][1]));
  float half_ = here.w * tall * pixels.y / max(point.w, 0.01);
  across = gl_VertexID % 2 == 0 ? -1.0 : 1.0;
  along = float(i) / float(count - 1);
  middle = here.xyz;
  gl_Position = point + vec4(side * across * (here.w > 0.0 ? max(half_, 0.8) : 0.0) / pixels * point.w, 0.0, 0.0);
}
