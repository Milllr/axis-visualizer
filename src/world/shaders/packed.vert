layout(location = 0) in vec3 at;
layout(location = 1) in vec3 normal;

uniform mat4 view;

out vec3 place;
out vec3 facing;

void main() {
  place = at;
  facing = normal;
  gl_Position = joined(view * vec4(at, 1.0));
}
