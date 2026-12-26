uniform sampler2D photo;
uniform float fade;

in vec2 at;
out vec4 pixel;

void main() {
  pixel = texture(photo, at) * smoothstep(0.0, 1.0, min(at.x, 1.0 - at.x) * fade);
  float thick = mix(0.04, 0.42, smoothstep(0.24, 0.6, at.y));
  pixel.rgb = mix(pixel.rgb, developed(haze, gl_FragCoord.xy).rgb * pixel.a, thick);
}
