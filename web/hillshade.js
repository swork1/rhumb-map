// What the graphics card runs for hillshade. `pkg/view/hillshade.blood` says what the numbers of a tile are.

export const HILLSHADE_PLACE = `
uniform mat4 matrix;
uniform vec4 rect;
in vec2 point;
out highp vec2 place;
void main() {
  gl_Position = matrix * vec4(point, 0, 1);
  place = mix(rect.xy, rect.zw, point);
}`;

export const HILLSHADE_PAINT = `
precision highp float;
uniform highp sampler2D heightTable;
uniform float slopeScale;
uniform float alphaScale;
uniform vec2 light;
uniform vec3 shadow, highlight, accent;
uniform float method, altitude, zoomScale;
in highp vec2 place;
out vec4 result;
float h(vec2 p, float n, float side) {
  return texture(heightTable, (p + 2.0) / side).r;
}
void main() {
  float side = float(textureSize(heightTable, 0).x);
  float n = side - 4.0;
  vec2 p = place * n;
  float dx = ((h(p + vec2(1, -1), n, side) + 2.0 * h(p + vec2(1, 0), n, side) + h(p + vec2(1, 1), n, side))
    - (h(p + vec2(-1, -1), n, side) + 2.0 * h(p + vec2(-1, 0), n, side) + h(p + vec2(-1, 1), n, side))) / 8.0;
  float dy = ((h(p + vec2(-1, 1), n, side) + 2.0 * h(p + vec2(0, 1), n, side) + h(p + vec2(1, 1), n, side))
    - (h(p + vec2(-1, -1), n, side) + 2.0 * h(p + vec2(0, -1), n, side) + h(p + vec2(1, -1), n, side))) / 8.0;
  float g = length(vec2(dx, dy));
  vec2 u = g > 0.0 ? vec2(dx, dy) / g : vec2(0.0);
  if (method > 0.5 && method < 1.5) {
    float slope = atan(slopeScale * g);
    float shade = sin(altitude) * cos(slope) + cos(altitude) * sin(slope) * dot(light, u);
    vec3 color = mix(shadow, highlight, clamp(shade, 0.0, 1.0));
    result = vec4(color, 1.0);
    return;
  }
  float s = 0.5 + 0.5 * 0.7943 * dot(light, u);
  float w = 0.1206 * sin(2.0 * atan(slopeScale * g));
  float a = 0.9603 * tanh(alphaScale * g);
  vec3 color = mix(mix(shadow, highlight, s), accent, w);
  result = vec4(color * a, a);
}`;
