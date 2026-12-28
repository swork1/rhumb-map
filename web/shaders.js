// What the graphics card runs for each drawing step.

import { SQUARE, SQUARE_PLACE } from "./atlas.js";

/** The numbers of the steps, as `pkg/view/drawing.blood` has them. */
export const [CLEAR, COVER, TILE, NO_TILES, TRIANGLES, EDGES, LINES, TABLE, TRIANGLES_BY, EDGES_BY, LINES_BY, DASHES, DASHED, CIRCLES, CIRCLES_BY,
  ATLAS, PUT, SQUARES, SQUARES_BY, PUT_LETTER, TIME, RASTER, OFFSET, PATTERN, PATTERN_BY, LINE_PAT, SORT] = Array.from({ length: 27 }, (_, i) => i + 1);
export const ROW = 1024; // How many colors there are in a row of a table, at most. A group has two to four.

// With `BY`, colors and sizes come from a table, where each group of features has two places (three with `SHIFT`, four with `PAT`). `BY` says which has the color.
const GIVEN = `
#ifdef BY
  uniform highp sampler2D table;
  in vec2 group;
  flat out highp vec4 color;
  flat out highp vec4 sizes;
  #ifdef PAT
    const int STEP = 4;
  #elif defined(SHIFT)
    const int STEP = 3;
  #else
    const int STEP = 2;
  #endif
  highp vec4 look(int i) { int at = int(group.x) * STEP + i; return texelFetch(table, ivec2(at % ROW, at / ROW), 0); }
#else
  uniform vec4 sizes;
#endif
`;
// Wrapped bilinear sample from a sub-image inside the icon atlas, with no border seams or bleeding.
const SAMPLE = `
uniform sampler2D atlas;
vec4 samplePat(vec4 rect, vec2 at) {
  if (rect.z <= 0.0 || rect.w <= 0.0) return vec4(0);
  vec2 sz = rect.zw, p = mod(at, sz) - 0.5, i = floor(p), f = p - i;
  ivec2 hi = ivec2(sz) - 1, o = ivec2(rect.xy);
  ivec2 a = o + clamp(ivec2(mod(i, sz)), ivec2(0), hi), b = o + clamp(ivec2(mod(i + 1.0, sz)), ivec2(0), hi);
  return mix(mix(texelFetch(atlas, a, 0), texelFetch(atlas, ivec2(b.x, a.y), 0), f.x),
    mix(texelFetch(atlas, ivec2(a.x, b.y), 0), texelFetch(atlas, b, 0), f.x), f.y);
}`;
const TAKEN = `
#ifdef BY
  flat in highp vec4 color;
  flat in highp vec4 sizes;
#else
  uniform vec4 color;
  uniform highp vec4 sizes;
#endif
`;
const LOOK = `
#ifdef BY
  color = look(BY);
  sizes = look(1);
#endif
`;
const PLACE = `
uniform mat4 matrix;
uniform vec2 size;
${GIVEN}
in vec2 point;
out highp vec2 exact;
void main() {
${LOOK}
  gl_Position = matrix * vec4(point, 0, 1);
  exact = (gl_Position.xy / gl_Position.w * 0.5 + 0.5) * size;
}`;
const PLAIN = `
precision mediump float;
${TAKEN}
out vec4 result;
void main() { result = color; }`;
// WebGL draws lines with hard steps. A pixel gets fainter the further its middle is from the exact line.
const SOFT = `
precision highp float;
${TAKEN}
in vec2 exact;
out vec4 result;
void main() { result = color * (1.0 - smoothstep(0.0, 1.0, distance(exact, gl_FragCoord.xy))); }`;

const PAT_PLACE = `
uniform mat4 matrix;
uniform vec2 scale;
in vec2 point;
#ifdef BY
  uniform highp sampler2D table;
  in vec2 group;
  highp vec4 look(int i) { int at = int(group.x) * 3 + i; return texelFetch(table, ivec2(at % ROW, at / ROW), 0); }
#else
  uniform vec4 looks[3];
  vec4 look(int i) { return looks[i]; }
#endif
flat out highp vec4 rect, tint;
flat out highp float imgRatio;
out highp vec2 at;
void main() {
  rect = look(0); vec4 place = look(1); tint = look(2); imgRatio = place.z;
  gl_Position = matrix * vec4(point, 0, 1);
  at = (place.xy + point * scale) * abs(place.z);
}`;
const PAT_PAINT = `
precision highp float;
${SAMPLE}
flat in vec4 rect, tint;
flat in float imgRatio;
in vec2 at;
out vec4 result;
void main() {
  vec4 found = samplePat(rect, at);
  result = imgRatio < 0.0 ? tint * smoothstep(-0.84 / max(abs(imgRatio), 1e-6), 0.84 / max(abs(imgRatio), 1e-6), (found.a - 0.75) * 8.0) : found * tint.a;
}`;

// `looks` is the color, the color of the edge, then the radius, the blur, and how wide the edge is. Lengths are in parts of the
// whole circle with its edge, which reaches from the middle to 1.
const SPOT = `
uniform mat4 matrix;
uniform vec2 size;
uniform float ratio;
in vec2 point;
in vec2 beside;
#ifdef BY
  uniform highp sampler2D table;
  in vec2 group;
  vec4 look(int i) { int at = int(group.x) * 3 + i; return texelFetch(table, ivec2(at % ROW, at / ROW), 0); }
#else
  uniform vec4 looks[3];
  vec4 look(int i) { return looks[i]; }
#endif
out highp vec2 away;
flat out highp vec4 color;
flat out highp vec4 edge;
flat out highp vec2 soft; // how much fades out, and where the edge starts
void main() {
  color = look(0);
  edge = look(1);
  vec4 sizes = look(2);
  float reach = max(sizes.x + sizes.z, 1e-6);
  soft = vec2(max(sizes.y, 1.0 / ratio / reach), sizes.z > 0.0 ? sizes.x / reach : 2.0);
  gl_Position = matrix * vec4(point, 0, 1);
  gl_Position.xy += beside * vec2(1, -1) * reach * 2.0 * ratio / size * gl_Position.w;
  away = beside;
}`;
const CIRCLE = `
precision highp float;
in vec2 away;
flat in vec4 color;
flat in vec4 edge;
flat in vec2 soft;
out vec4 result;
void main() {
  float from = length(away);
  float inside = 1.0 - smoothstep(1.0 - soft.x, 1.0, from);
  result = inside * mix(color, edge, soft.y > 1.0 ? 0.0 : smoothstep(soft.y - soft.x, soft.y, from));
}`;

// `sizes` is how far a line goes to each side, how far the gap in it goes, the blur, and the width that dashes count in, in pixels of the page. A line goes
// on for half a pixel of the screen, and fades out over a whole one.
const BESIDE = `
uniform mat4 matrix;
uniform vec2 size;
uniform float ratio;
${GIVEN}
in vec2 point;
in vec2 beside;
in vec2 around;
out highp vec2 away;
#if defined(DASH) || defined(PAT)
  #ifndef BY
    in vec2 group;
  #endif
  uniform float measure;
  out highp float along;
#endif
#if defined(PAT) && defined(BY)
  flat out highp vec4 rect;
#endif
#ifdef SHIFT
  in vec2 shift;
  #ifndef BY
    uniform float offset;
  #endif
#endif
// To the side of a line as it goes on the turned map, for pixels of the page.
vec2 onScreen(vec2 side) { return mat2(matrix) * side / length(matrix[0].xy * size) * 2.0 * ratio; }
void main() {
${LOOK}
#if defined(PAT) && defined(BY)
  rect = look(3);
#endif
  float reach = sizes.x + 0.5 / ratio;
  gl_Position = matrix * vec4(point, 0, 1);
#ifdef SHIFT
  gl_Position.xy += onScreen(shift) * (
  #ifdef BY
    look(2).x
  #else
    offset
  #endif
  ) * gl_Position.w;
#endif
  gl_Position.xy += onScreen(beside) * reach * gl_Position.w;
  away = around * reach;
#if defined(DASH) || defined(PAT)
  along = group.y * measure;
#endif
}`;
const LINE = `
precision highp float;
${TAKEN}
uniform float ratio;
in vec2 away;
out vec4 result;
#ifdef PAT
  ${SAMPLE}
  in float along;
  #ifdef BY
    flat in vec4 rect;
  #else
    uniform vec4 rect;
  #endif
#endif
#ifdef DASH
  in float along;
  uniform vec3 pattern; // its length, 1 for round ends, and how many dashes
  uniform vec2 dashes[64];
  // How much of a pixel is in a dash. All in widths of the line, and beyond is how far it is past the end of a dash.
  float dash(float across) {
    float at = mod(along / sizes.w, pattern.x);
    float inside = -1e6;
    for (int i = 0; i < int(pattern.z); i++) {
      float beyond = max(dashes[i].x - at, at - dashes[i].y);
      inside = max(inside, pattern.y > 0.0 ? 0.5 - length(vec2(max(beyond, 0.0), across / 2.0)) : -beyond);
    }
    return smoothstep(-1.0, 1.0, inside * sizes.w * ratio);
  }
#endif
void main() {
  float from = length(away);
  float soft = sizes.z + 1.0 / ratio;
  float inner = sizes.y > 0.0 ? sizes.y + 0.5 / ratio : 0.0;
  float outer = sizes.x + 0.5 / ratio;
  float alpha = clamp(min(from - inner + soft, outer - from) / soft, 0.0, 1.0);
#ifdef PAT
  float width = max(2.0 * sizes.x, 1e-6);
  float u = mod(along / (width * rect.z / max(rect.w, 1.0)), 1.0) * (rect.z + 2.0) - 1.0;
  float v = (0.5 - away.y / width) * (rect.w + 0.5) - 0.25; // a little past both edges of the image
  result = samplePat(rect, vec2(clamp(u, 0.5, rect.z - 0.5), clamp(v, 0.5, rect.w - 0.5))) * color.a * alpha;
#else
  result = color * alpha;
#endif
#ifdef DASH
  if (sizes.w > 0.0) result *= dash(away.y / outer);
#endif
}`;

const RASTER_PLACE = `
uniform mat4 matrix;
uniform vec4 rect;
in vec2 point;
out highp vec2 place;
void main() {
  gl_Position = matrix * vec4(point, 0, 1);
  place = mix(rect.xy, rect.zw, point);
}`;
const RASTER_PAINT = `
precision highp float;
uniform sampler2D atlas;
uniform float opacity;
uniform vec4 adjust; // hue (rad), bmin, bmax, sat
uniform float contrast;
in vec2 place;
out vec4 result;
void main() {
  vec4 c = texture(atlas, place);
  vec3 rgb = c.a > 0.0 ? c.rgb / c.a : vec3(0.0);
  if (adjust.x != 0.0) {
    float co = cos(adjust.x), si = sin(adjust.x);
    vec3 k = vec3(sqrt(1.0 / 3.0));
    rgb = rgb * co + cross(k, rgb) * si + k * dot(k, rgb) * (1.0 - co);
  }
  float more = adjust.w > 0.0 ? 1.0 / max(1.0 - adjust.w, 0.001) : 1.0 + adjust.w; // How far a color is from gray, times this.
  rgb = mix(vec3((rgb.r + rgb.g + rgb.b) / 3.0), rgb, more);
  rgb = contrast > 0.0 ? (rgb - 0.5) / max(1.0 - contrast, 1e-6) + 0.5 : (rgb - 0.5) * (1.0 + contrast) + 0.5;
  rgb = mix(vec3(adjust.y), vec3(adjust.z), clamp(rgb, 0.0, 1.0));
  float a = c.a * opacity;
  result = vec4(rgb * a, a);
}`;

export const INPUTS = ["point", "beside", "around", "group", "shift"]; // Two numbers for each. The fourth has the group, and how far along a line it is.
export const UNIFORMS = ["matrix", "size", "color", "sizes", "ratio", "measure", "offset", "pattern", "dashes", "looks", "atlas", "parts", "shown", "time", "turn", "scale", "rect", "opacity",
  "adjust", "contrast"];
// What each step draws with: the two parts of its program, and what is defined for them.
export const PROGRAMS = {
  [COVER]: [PLACE, PLAIN], [TRIANGLES]: [PLACE, PLAIN], [EDGES]: [PLACE, SOFT], [LINES]: [BESIDE, LINE],
  [TRIANGLES_BY]: [PLACE, PLAIN, "BY 0"], [EDGES_BY]: [PLACE, SOFT, "BY 1"], [LINES_BY]: [BESIDE, LINE, "BY 0"],
  [CIRCLES]: [SPOT, CIRCLE], [CIRCLES_BY]: [SPOT, CIRCLE, "BY 0"],
  [SQUARES]: [SQUARE_PLACE, SQUARE], [SQUARES_BY]: [SQUARE_PLACE, SQUARE, "BY 0"],
  [PATTERN]: [PAT_PLACE, PAT_PAINT], [PATTERN_BY]: [PAT_PLACE, PAT_PAINT, "BY 0"],
  [RASTER]: [RASTER_PLACE, RASTER_PAINT],
};
