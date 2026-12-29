// What the graphics card runs for buildings. `pkg/fill/buildings.blood` says what the numbers of a point are, and
// `pkg/view/buildings.blood` those of a layer.
/** `height_at` tells how high the ground is. */
export const building_place = (height_at) => `
uniform mat4 matrix;
${height_at}
uniform vec4 looks[3]; // where the light is and how strong, its color and whether walls get darker, and how high the ground is drawn
in vec2 point;
in vec2 beside; // which way it looks, and the middle of the building
in vec2 group;
in vec2 around;
#ifdef PAT
  #define GROUP around.x
  #define STEP 5
#else
  #define GROUP group.x
  #define STEP 2
#endif
#ifdef BY
  uniform highp sampler2D table;
  vec4 look(int i) { int at = int(GROUP) / 2 * STEP + i; return texelFetch(table, ivec2(at % ROW, at / ROW), 0); }
#else
  uniform vec4 color, sizes, patRect, patPlace, patTint;
  vec4 look(int i) { return i == 0 ? color : i == 1 ? sizes : i == 2 ? patRect : i == 3 ? patPlace : patTint; }
#endif
out highp vec4 lit;
#ifdef PAT
  out highp vec2 patAt; flat out highp vec4 outRect, outTint; flat out highp float outRatio, outStrong, outFaces, outOpacity; out highp float outDark; flat out highp vec3 outLight, outFloor;
#endif
void main() {
  vec4 shade = look(0), sizes = look(1);
  float top = float(int(GROUP) % 2), strong = looks[0].w;
  vec2 middle = vec2(mod(beside.y, 4096.0), floor(beside.y / 4096.0)) / 4095.0;
  float ground = height_at(middle) * looks[2].x;
  // On a slope, a building begins below the ground on its lower side.
  float below = split > 0.0 && top == 0.0 && sizes.x == 0.0 ? max(ground - height_at(point) * looks[2].x, 0.0) + 5.0 : 0.0;
  gl_Position = matrix * vec4(point, ground + (top > 0.0 ? sizes.y : sizes.x) - below, 1);
  bool roof = beside.x > 1.0;
  float turn = beside.x * 6.283185307179586;
  float faces = clamp(dot(roof ? vec3(0, 0, 1) : vec3(cos(turn), sin(turn), 0), looks[0].xyz), 0.0, 1.0);
  // The stronger the light, the darker is what it does not reach. Dark colors get more than their own brightness.
  float bright = mix(1.0 - strong, max(1.0 + strong - dot(shade.rgb, vec3(0.2126, 0.7152, 0.0722)), 1.0), faces);
  // Other maps leave out walls that look exactly west, so the same is done here.
  float dark = 1.0;
  if (!roof && beside.x != 0.5 && looks[1].w > 0.0) {
    float least = 0.98 - 0.28 * strong, most = sqrt(sizes.y / 150.0);
    dark = clamp((top + (split > 0.0 ? 0.0 : sizes.x)) * most, least, 1.0);
    // What is below the ground goes on as above it.
    dark -= (clamp(most, least, 1.0) - dark) * below / max(sizes.y, 1.0);
  }
  // Even black is a little bright, and so is what a colored light has nothing of.
  // One that is clear does not hide others.
  if (sizes.z <= 0.0) gl_Position = vec4(0, 0, -2, 1);
  lit = vec4(clamp((shade.rgb + 0.03) * bright * dark * looks[1].rgb, 0.3 * (1.0 - looks[1].rgb), vec3(1)), 1) * sizes.z;
#ifdef PAT
  vec4 rect = look(2), place = look(3), tint = look(4);
  float ratio = abs(place.z), height = top > 0.0 ? sizes.y : sizes.x;
  patAt = (roof ? place.xy + point * sizes.w : vec2(place.x + around.y * sizes.w, place.y - height * place.w)) * ratio;
  outRect = rect; outTint = tint; outRatio = place.z; outStrong = looks[0].w; outFaces = faces; outDark = dark; outOpacity = sizes.z;
  outLight = looks[1].rgb; outFloor = 0.3 * (1.0 - looks[1].rgb);
#endif
}`;
export const building_paint = (sample) => `
precision highp float;
in highp vec4 lit;
out vec4 result;
#ifdef PAT
  ${sample}
  in highp vec2 patAt; flat in highp vec4 outRect, outTint; flat in highp float outRatio, outStrong, outFaces, outOpacity; in highp float outDark; flat in highp vec3 outLight, outFloor;
#endif
void main() {
#ifdef PAT
  if (outRect.z <= 0.0) { result = vec4(0); return; }
  vec4 found = samplePat(outRect, patAt);
  float alpha = found.a, ratio = outRatio;
  vec3 color = found.rgb / max(found.a, 1e-6);
  if (ratio < 0.0) {
    alpha = smoothstep(-0.84 / max(-ratio, 1e-6), 0.84 / max(-ratio, 1e-6), (found.a - 0.75) * 8.0) * outTint.a;
    color = outTint.rgb / max(outTint.a, 1e-6);
  }
  float bright = mix(1.0 - outStrong, max(1.0 + outStrong - dot(color, vec3(0.2126, 0.7152, 0.0722)), 1.0), outFaces) * outDark;
  result = vec4(clamp(color * bright * outLight, outFloor, vec3(1)), 1.0) * alpha * outOpacity;
#else
  result = lit;
#endif
}`;
