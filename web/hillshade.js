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
uniform highp sampler2D slopeTable;
uniform float latTop, latBottom;
uniform float exag;
uniform float method, count;
uniform float azimuths[4];
uniform float altitudes[4];
uniform vec4 shadows[4];
uniform vec4 highlights[4];
uniform vec4 accent;
in highp vec2 place;
out vec4 result;

float aspectOf(vec2 d) {
  if (d.x != 0.0) return atan(d.y, -d.x);
  return d.y > 0.0 ? 1.5707963267948966 : -1.5707963267948966;
}

float sideShade(float aspect, float az) {
  float a = az + 3.141592653589793;
  return abs(mod((aspect + a) / 3.141592653589793 + 0.5, 2.0) - 1.0);
}

float lightShade(vec2 d, float az, float alt) {
  float ca = cos(alt), sa = sin(alt);
  float caz = -cos(az), saz = -sin(az);
  return (sa - (d.y * caz * ca - d.x * saz * ca)) / sqrt(1.0 + dot(d, d));
}

void main() {
  float side = float(textureSize(slopeTable, 0).x);
  vec2 uv = (place * (side - 2.0) + 1.0) / side;
  vec2 stored = texture(slopeTable, uv).rg;
  float lat = mix(latTop, latBottom, place.y);
  vec2 d = (stored - 128.0 / 255.0) * 8.0 / cos(lat);
  float slope = length(d);
  float aspect = aspectOf(d);
  if (method > 0.5 && method < 1.5) {
    vec2 e = d * exag * 2.0;
    float shade = clamp(lightShade(e, azimuths[0], altitudes[0]), 0.0, 1.0);
    result = shade > 0.5 ? highlights[0] * (2.0 * shade - 1.0) : shadows[0] * (1.0 - 2.0 * shade);
    return;
  }
  if (method > 1.5 && method < 2.5) {
    vec2 e = d * exag * 2.0;
    float angle = clamp(acos(lightShade(e, azimuths[0], altitudes[0])), 0.0, 1.5707963267948966);
    float k = atan(length(e)) * 4.0 / (3.141592653589793 * 3.141592653589793);
    result = shadows[0] * (angle * k) + highlights[0] * ((1.5707963267948966 - angle) * k);
    return;
  }
  if (method > 2.5 && method < 3.5) {
    vec2 e = d * exag * 2.0;
    float s = atan(length(e)) * 2.0 / 3.141592653589793;
    float a = 1.0 - sideShade(aspectOf(e), azimuths[0]);
    result = shadows[0] * (s * a) + highlights[0] * (s * (1.0 - a));
    return;
  }
  if (method > 3.5) {
    vec2 e = d * exag * 2.0;
    float inv = 1.0 / count;
    result = vec4(0.0);
    for (int i = 0; i < 4; i++) {
      if (float(i) >= count) break;
      float shade = clamp(lightShade(e, azimuths[i], altitudes[i]), 0.0, 1.0);
      result += shade > 0.5 ? highlights[i] * (2.0 * shade - 1.0) * inv : shadows[i] * (1.0 - 2.0 * shade) * inv;
    }
    return;
  }
  float intensity = exag;
  float sl = atan(0.625 * slope);
  float base = 1.875 - intensity * 1.75;
  float maxValue = 1.5707963267948966;
  float scaled = intensity != 0.5 ? ((pow(base, sl) - 1.0) / (pow(base, maxValue) - 1.0)) * maxValue : sl;
  float gain = clamp(intensity * 2.0, 0.0, 1.0);
  vec4 acColor = (1.0 - cos(scaled)) * accent * gain;
  vec4 shColor = mix(shadows[0], highlights[0], sideShade(aspect, azimuths[0])) * sin(scaled) * gain;
  result = acColor * (1.0 - shColor.a) + shColor;
}`;
