uniform mat4 view;
uniform float ground;
uniform int spokes;
uniform int rings;

out vec3 place;

void main() {
  float around = float(gl_VertexID % (spokes + 1)) / float(spokes) * 6.2831853;
  float share = float(gl_VertexID / (spokes + 1)) / float(rings);
  float far = 130.0 * share * share;
  vec2 at = vec2(cos(around), sin(around)) * far;
  place = vec3(at.x, ground - fallen(at), at.y);
  gl_Position = joined(view * vec4(place, 1.0));
}
