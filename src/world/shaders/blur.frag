uniform sampler2D from;
uniform vec2 step;
uniform float lowest;

out vec4 pixel;

const float WEIGHTS[7] = float[7](0.1365, 0.1282, 0.1062, 0.0776, 0.05, 0.0284, 0.0142);

void main() {
  vec2 at = gl_FragCoord.xy / vec2(textureSize(from, 0));
  vec4 sum = vec4(0.0);
  for (int i = -6; i <= 6; i++) {
    float off = float(i) * 2.0 - 0.5 * sign(float(i));
    vec4 color = texture(from, at + step * off);
    color.rgb = max(color.rgb - lowest, 0.0) / (1.0 - lowest);
    sum += color * WEIGHTS[abs(i)];
  }
  pixel = sum;
}
