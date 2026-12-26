uniform vec4 ink;
uniform float tail;
uniform float solid;

in float along;
in float across;
in vec3 middle;
out vec4 pixel;

void main() {
  vec3 toEye = normalize(eye - middle);
  vec3 normal = normalize(toEye * sqrt(max(0.0, 1.0 - across * across)) + vec3(0.0, across, 0.0) * 0.6);
  vec3 round_ = ink.rgb * (0.72 + 0.38 * max(dot(normal, sun), 0.0));
  float alpha = ink.a * mix(1.0, smoothstep(0.0, 0.9, along), tail);
  pixel = vec4(developed(mix(ink.rgb, round_, solid), gl_FragCoord.xy).rgb * alpha, alpha);
}
