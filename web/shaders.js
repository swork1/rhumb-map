// What the graphics card runs for each drawing step.

import { SQUARE, square_place } from "./atlas.js";
import { building_paint, building_place } from "./buildings.js";
import { HEATMAP_ADD, HEATMAP_PAINT, heatmap_place } from "./heatmap.js";
import { SKY_PAINT } from "./sky.js";

/** The numbers of the steps, as `pkg/view/drawing.blood` has them. */
export const [CLEAR, COVER, TILE, NO_TILES, TRIANGLES, EDGES, LINES, TABLE, TRIANGLES_BY, EDGES_BY, LINES_BY, DASHES, DASHED, CIRCLES, CIRCLES_BY,
  ATLAS, PUT, SQUARES, SQUARES_BY, PUT_LETTER, TIME, RASTER, OFFSET, PATTERN, PATTERN_BY, LINE_PAT, SORT, TILT, PICTURE, PICTURE_DONE, DRAPE, SKY, HEIGHTS, STAND, BUILDINGS, SEEN_THROUGH, BUILDINGS_PAT] = Array.from({ length: 37 }, (_, i) => i + 1);
export const BUILDINGS_BY = -BUILDINGS; // no step of its own
export const BUILDINGS_BY_PAT = -BUILDINGS_PAT; // no step of its own
export const [HEATMAP_BEGIN, HEATMAP_POINTS, HEATMAP_COLORS, HEATMAP_DRAW] = [43, 44, 45, 46];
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
// Where something is that is so many pixels of the page to the right and down on the map, as seen from another place on it.
const TILTED = `
// How much lower the map gets when it is tilted, how much nearer a pixel further down is, and where on the screen its middle is.
uniform vec4 tilt;
// A side of a tile, as if that was the middle of the screen.
vec2 side_of(vec4 side) { return side.xy - tilt.zw * side.w; }`;
export const ON_MAP = `
uniform vec2 size;
uniform float ratio;
${TILTED}
vec4 onMap(vec2 by) {
  float nearer = -by.y * tilt.y;
  return vec4(vec2(by.x, -by.y * tilt.x) * 2.0 * ratio / size + tilt.zw * nearer, 0, nearer);
}`;
// How high the ground is at a place of the tile in meters, as `pkg/view/ground/slopes.blood` has it. Beyond the tile it goes on as before.
const HEIGHT_AT = `
uniform highp sampler2D heights;
uniform float split; // into how many parts the heights split each side, or 0 for flat ground
float height_in(vec2 at) {
  vec2 from = min(floor(at), split - 1.0), part = at - from;
  ivec2 i = ivec2(from) + 1;
  vec2 rows = mix(vec2(texelFetch(heights, i, 0).r, texelFetch(heights, i + ivec2(0, 1), 0).r), vec2(texelFetch(heights, i + ivec2(1, 0), 0).r, texelFetch(heights, i + 1, 0).r), part.x);
  return mix(rows.x, rows.y, part.y);
}
float height_at(vec2 place) {
  if (split == 0.0) return 0.0;
  vec2 at = clamp(place, 0.0, 1.0) * split, over = place * split - at;
  float height = height_in(at), far = length(over);
  return far == 0.0 ? height : height + (height - height_in(clamp(at - over / far * 8.0, 0.0, split))) * far / 8.0;
}
`;
export const STANDS = `
${HEIGHT_AT}
// How far on the tile it is to so many pixels of the page to the right and down.
vec2 on_tile(vec2 by) {
  vec2 scale = size / 2.0 / ratio * vec2(1, -1.0 / tilt.x), x = side_of(matrix[0]) * scale, y = side_of(matrix[1]) * scale;
  return vec2(dot(by, x), dot(by, y)) / dot(x, x);
}
// Where something is that is so many pixels to the right and down of a place on the ground, and lies on that too.
vec4 on_ground(vec4 from, vec2 place, vec2 by) {
  from += onMap(by);
  return split == 0.0 ? from : from + matrix[2] * (height_at(place + on_tile(by)) - height_at(place));
}`;
const BUILDING_PLACE = building_place(HEIGHT_AT);
const BUILDING = building_paint(SAMPLE);
const SQUARE_PLACE = square_place(ON_MAP + STANDS);
const PLACE = `
uniform mat4 matrix;
uniform vec2 size;
${GIVEN}
in vec2 point;
out highp vec3 exact; // The place on the screen times how far away it is, and that, because WebGL mixes both as on the map.
void main() {
${LOOK}
  gl_Position = matrix * vec4(point, 0, 1);
  exact = vec3((gl_Position.xy + gl_Position.w) * 0.5 * size, gl_Position.w);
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
in vec3 exact;
out vec4 result;
void main() { result = color * (1.0 - smoothstep(0.0, 1.0, distance(exact.xy / exact.z, gl_FragCoord.xy))); }`;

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
${ON_MAP}
${STANDS}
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
  gl_Position = matrix * vec4(point, height_at(point), 1);
  // All of it is hidden where its middle is, but not by the ground in front of its lower half.
  float far = gl_Position.w, less = min(2.0 * reach * far * far * tilt.y / tilt.x + 0.03 * far, far / 2.0);
  float deep = (gl_Position.z - less) / (far - less);
  // The last of the sizes says how it lies on a tilted map: 1 for flat on it, and 2 more for as large everywhere.
  bool lies = mod(sizes.w, 2.0) == 1.0;
  float larger = sizes.w >= 2.0 ? gl_Position.w : 1.0;
  soft = vec2(max(sizes.y, gl_Position.w / larger / ratio / reach), sizes.z > 0.0 ? sizes.x / reach : 2.0);
  if (lies) gl_Position = on_ground(gl_Position, point, beside * reach * larger);
  else gl_Position.xy += beside * vec2(1, -1) * reach * larger * 2.0 * ratio / size;
  if (split != 0.0) gl_Position.z = deep * gl_Position.w;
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
${TILTED}
in vec2 beside;
in vec2 around;
out highp vec2 away;
out highp float fine; // how many pixels of the screen go across one of the page there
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
// How wide the tile is in pixels of the page, before the map is tilted.
float width() { return sqrt(abs(determinant(mat2(side_of(matrix[0]), side_of(matrix[1])))) * size.x * size.y / tilt.x) / 2.0 / ratio; }
// So many pixels to the side of a line, on the map.
vec4 aside(vec2 side) { return matrix * vec4(side / width(), 0, 0); }
void main() {
${LOOK}
#if defined(PAT) && defined(BY)
  rect = look(3);
#endif
  gl_Position = matrix * vec4(point, 0, 1);
  fine = ratio;
  if (tilt.y != 0.0) {
    float near = max(gl_Position.w, 0.01), side = length(beside);
    vec4 one = aside(side > 0.0 ? beside / side : vec2(1, 0));
    fine = max(length((one.xy - gl_Position.xy / near * one.w) / near * size) / 2.0, ratio * 0.02);
  }
  float reach = sizes.x + 0.5 / fine;
#ifdef SHIFT
  gl_Position += aside(shift) * (
  #ifdef BY
    look(2).x
  #else
    offset
  #endif
  );
#endif
  gl_Position += aside(beside) * reach;
  away = around * reach;
#if defined(DASH) || defined(PAT)
  along = group.y * measure;
#endif
}`;
const LINE = `
precision highp float;
${TAKEN}
in float fine;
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
    return smoothstep(-1.0, 1.0, inside * sizes.w * fine);
  }
#endif
void main() {
  float from = length(away);
  float soft = sizes.z + 1.0 / fine;
  float inner = sizes.y > 0.0 ? sizes.y + 0.5 / fine : 0.0;
  float outer = sizes.x + 0.5 / fine;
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
export const UNIFORMS = ["matrix", "size", "color", "sizes", "ratio", "measure", "offset", "pattern", "dashes", "looks", "atlas", "parts", "shown", "time", "turn", "tilt", "scale", "rect", "opacity",
  "adjust", "contrast", "colors", "marks", "from", "over", "heights", "split", "pat", "accum"];
// What each step draws with: the two parts of its program, and what is defined for them.
export const PROGRAMS = {
  [COVER]: [PLACE, PLAIN], [TRIANGLES]: [PLACE, PLAIN], [EDGES]: [PLACE, SOFT], [LINES]: [BESIDE, LINE],
  [TRIANGLES_BY]: [PLACE, PLAIN, "BY 0"], [EDGES_BY]: [PLACE, SOFT, "BY 1"], [LINES_BY]: [BESIDE, LINE, "BY 0"],
  [CIRCLES]: [SPOT, CIRCLE], [CIRCLES_BY]: [SPOT, CIRCLE, "BY 0"],
  [SQUARES]: [SQUARE_PLACE, SQUARE], [SQUARES_BY]: [SQUARE_PLACE, SQUARE, "BY 0"],
  [PATTERN]: [PAT_PLACE, PAT_PAINT], [PATTERN_BY]: [PAT_PLACE, PAT_PAINT, "BY 0"],
  [RASTER]: [RASTER_PLACE, RASTER_PAINT],
  [SKY]: [PLACE, SKY_PAINT],
  [BUILDINGS]: [BUILDING_PLACE, BUILDING], [BUILDINGS_BY]: [BUILDING_PLACE, BUILDING, "BY 0"],
  [BUILDINGS_PAT]: [BUILDING_PLACE, BUILDING, "PAT"], [BUILDINGS_BY_PAT]: [BUILDING_PLACE, BUILDING, "BY 0", "PAT"],
  [HEATMAP_POINTS]: [heatmap_place(ON_MAP), HEATMAP_ADD], [-HEATMAP_POINTS]: [heatmap_place(ON_MAP), HEATMAP_ADD, "BY 0"], [HEATMAP_DRAW]: [RASTER_PLACE, HEATMAP_PAINT],
};
