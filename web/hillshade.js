// What the graphics card runs for hillshade. `pkg/view/hillshade.blood` says what the numbers of a tile are.

// Finds the slopes of a tile from its heights, of which there are two more on each side.
export const SLOPES_PAINT = `
precision highp float;
uniform highp sampler2D heights;
uniform vec4 looks; // how much a meter counts
out vec4 result;
float at(int x, int y) { return texelFetch(heights, ivec2(gl_FragCoord.xy) + ivec2(x, y), 0).r; }
void main() {
  float left = at(0, 0) + 2.0 * at(0, 1) + at(0, 2), right = at(2, 0) + 2.0 * at(2, 1) + at(2, 2);
  float top = at(0, 0) + 2.0 * at(1, 0) + at(2, 0), bottom = at(0, 2) + 2.0 * at(1, 2) + at(2, 2);
  result = vec4(vec2(right - left, bottom - top) / 64.0 * looks.x + 128.0 / 255.0, 0, 1);
}`;

export const HILLSHADE_PAINT = `
precision highp float;
uniform highp sampler2D slopeTable;
uniform vec4 shade[15];
in highp vec2 place;
out vec4 result;

float aspectOf(vec2 d) {
  if (d.x != 0.0) return atan(d.y, -d.x);
  return d.y > 0.0 ? 1.5707963267948966 : -1.5707963267948966;
}

float sideShade(float aspect, vec4 light) {
  float azimuth = atan(light.w, light.z);
  return abs(mod((aspect + azimuth) / 3.141592653589793 + 0.5, 2.0) - 1.0);
}

float lightShade(vec2 d, vec4 light) {
  return (light.y - (d.y * light.z * light.x - d.x * light.w * light.x)) / sqrt(1.0 + dot(d, d));
}

float scaledSlope(float sl) {
  float intensity = shade[0].y;
  return intensity != 0.5 ? ((pow(shade[1].z, sl) - 1.0) / (shade[1].w - 1.0)) * 1.5707963267948966 : sl;
}

void main() {
  float side = float(textureSize(slopeTable, 0).x);
  vec2 uv = (place * (side - 2.0) + 1.0) / side;
  vec2 stored = texture(slopeTable, uv).rg;
  float lat = mix(shade[1].x, shade[1].y, place.y);
  vec2 d = (stored - 128.0 / 255.0) * 8.0 / cos(lat);
  float slope = length(d);
  float aspect = aspectOf(d);
  float method = shade[0].x;
  float exag = shade[0].y;
  vec2 e = d * exag * 2.0;
  vec4 light0 = shade[3];
  vec4 shadow0 = shade[4];
  vec4 highlight0 = shade[5];
  if (method > 0.5 && method < 1.5) {
    float s = clamp(lightShade(e, light0), 0.0, 1.0);
    result = s > 0.5 ? highlight0 * (2.0 * s - 1.0) : shadow0 * (1.0 - 2.0 * s);
    return;
  }
  if (method > 1.5 && method < 2.5) {
    float angle = clamp(acos(lightShade(e, light0)), 0.0, 1.5707963267948966);
    float k = atan(length(e)) * 4.0 / (3.141592653589793 * 3.141592653589793);
    result = shadow0 * (angle * k) + highlight0 * ((1.5707963267948966 - angle) * k);
    return;
  }
  if (method > 2.5 && method < 3.5) {
    float s = atan(length(e)) * 2.0 / 3.141592653589793;
    float a = 1.0 - sideShade(aspect, light0);
    result = shadow0 * (s * a) + highlight0 * (s * (1.0 - a));
    return;
  }
  if (method > 3.5) {
    float inv = 1.0 / shade[0].z;
    result = vec4(0.0);
    for (int i = 0; i < 4; i++) {
      if (float(i) < shade[0].z) {
        vec4 light = shade[3 + 3 * i];
        float s = clamp(lightShade(e, light), 0.0, 1.0);
        result += s > 0.5 ? shade[5 + 3 * i] * (2.0 * s - 1.0) * inv : shade[4 + 3 * i] * (1.0 - 2.0 * s) * inv;
      }
    }
    return;
  }
  float scaled = scaledSlope(atan(0.625 * slope));
  float gain = clamp(exag * 2.0, 0.0, 1.0);
  vec4 acColor = (1.0 - cos(scaled)) * shade[2] * gain;
  vec4 shColor = mix(shadow0, highlight0, sideShade(aspect, light0)) * sin(scaled) * gain;
  result = acColor * (1.0 - shColor.a) + shColor;
}`;
