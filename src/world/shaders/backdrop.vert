uniform mat4 turn;
uniform vec4 span;
uniform ivec2 parts;

out vec2 at;

void main() {
  vec2 share = vec2(gl_VertexID % (parts.x + 1), gl_VertexID / (parts.x + 1)) / vec2(parts);
  float around = mix(span.x, span.y, share.x);
  float up = mix(span.z, span.w, share.y);
  at = vec2(share.x, 1.0 - share.y);
  vec4 far = turn * vec4(cos(around) * cos(up), sin(up), sin(around) * cos(up), 1.0);
  gl_Position = far.xyww;
}
