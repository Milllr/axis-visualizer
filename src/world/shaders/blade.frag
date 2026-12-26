uniform sampler2DShadow nearShadow;
uniform sampler2DShadow stillShadow;

in vec3 tint;
in vec3 nearAt;
in vec3 stillAt;
in float tip;
in float petal;
out vec4 pixel;

float open(sampler2DShadow map, vec3 at) {
  vec3 share = at * 0.5 + 0.5;
  return any(greaterThan(abs(share - 0.5), vec3(0.499))) ? 1.0 : texture(map, share);
}

void main() {
  float shade = min(open(nearShadow, nearAt), open(stillShadow, stillAt));
  float deep = petal > 0.5 ? 1.0 : mix(0.42, 1.18, tip);
  vec3 color = tint * deep * (skylight * 1.1 + sunlight * shade * mix(0.75, 1.15, tip));
  pixel = developed(color, gl_FragCoord.xy);
}
