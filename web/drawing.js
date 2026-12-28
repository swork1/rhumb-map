// Follows the drawing steps from the WebAssembly with WebGL. `pkg/view/drawing.blood` says what each step means.

import { Atlas, SQUARE, SQUARE_PLACE } from "./atlas.js";

const [CLEAR, COVER, TILE, NO_TILES, TRIANGLES, EDGES, LINES, TABLE, TRIANGLES_BY, EDGES_BY, LINES_BY, DASHES, DASHED, CIRCLES, CIRCLES_BY,
  ATLAS, PUT, SQUARES, SQUARES_BY, PUT_LETTER, TIME, OFFSET, PATTERN, PATTERN_BY, LINE_PAT] = Array.from({ length: 25 }, (_, i) => i + 1);
const ROW = 1024; // How many colors there are in a row of a table, at most. A group has two to four.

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
void main() {
${LOOK}
#if defined(PAT) && defined(BY)
  rect = look(3);
#endif
  float reach = sizes.x + 0.5 / ratio;
  gl_Position = matrix * vec4(point, 0, 1);
#ifdef SHIFT
  gl_Position.xy += shift * vec2(1, -1) * (
  #ifdef BY
    look(2).x
  #else
    offset
  #endif
  ) * 2.0 * ratio / size * gl_Position.w;
#endif
  gl_Position.xy += beside * vec2(1, -1) * reach * 2.0 * ratio / size * gl_Position.w;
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
  float v = (0.5 - away.y / width) * rect.w;
  result = samplePat(rect, vec2(clamp(u, 0.5, rect.z - 0.5), clamp(v, 0.5, rect.w - 0.5))) * color.a * alpha;
#else
  result = color * alpha;
#endif
#ifdef DASH
  if (sizes.w > 0.0) result *= dash(away.y / outer);
#endif
}`;

const INPUTS = ["point", "beside", "around", "group", "shift"]; // Two numbers for each. The fourth has the group, and how far along a line it is.
const UNIFORMS = ["matrix", "size", "color", "sizes", "ratio", "measure", "offset", "pattern", "dashes", "looks", "atlas", "parts", "shown", "time", "scale", "rect"];
// What each step draws with: the two parts of its program, and what is defined for them.
const PROGRAMS = {
  [COVER]: [PLACE, PLAIN], [TRIANGLES]: [PLACE, PLAIN], [EDGES]: [PLACE, SOFT], [LINES]: [BESIDE, LINE],
  [TRIANGLES_BY]: [PLACE, PLAIN, "BY 0"], [EDGES_BY]: [PLACE, SOFT, "BY 1"], [LINES_BY]: [BESIDE, LINE, "BY 0"],
  [CIRCLES]: [SPOT, CIRCLE], [CIRCLES_BY]: [SPOT, CIRCLE, "BY 0"],
  [SQUARES]: [SQUARE_PLACE, SQUARE], [SQUARES_BY]: [SQUARE_PLACE, SQUARE, "BY 0"],
  [PATTERN]: [PAT_PLACE, PAT_PAINT], [PATTERN_BY]: [PAT_PLACE, PAT_PAINT, "BY 0"],
};
const WHOLE = new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]);
const WHOLE_SCREEN = new Float32Array([2, 0, 0, 0, 0, 2, 0, 0, 0, 0, 1, 0, -1, -1, 0, 1]);

export class Drawing {
  #gl;
  #programs = {}; // those that were needed so far
  #dashes; // of the next lines
  #time; // of the next icons and words
  #ratio;
  #square;
  #atlases;
  #shapes = new Map(); // number of a shape to where its points are, and its tables

  constructor(gl) {
    this.#gl = gl;
    this.#atlases = [new Atlas(gl), new Atlas(gl, true)];
    this.#square = this.#points(2, WHOLE);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); // The colors are multiplied by alpha already.
  }

  /** `each` is how many numbers a point has. */
  add(number, each, points) {
    this.#shapes.set(number, this.#points(each, points));
  }

  /** Lets go of a shape. */
  drop(number) {
    const { buffer, list, tables } = this.#shapes.get(number);
    for (const table of tables.values()) this.#gl.deleteTexture(table);
    this.#gl.deleteBuffer(buffer);
    this.#gl.deleteVertexArray(list);
    this.#shapes.delete(number);
  }

  /** Lets go of all shapes. */
  forget() {
    for (const number of this.#shapes.keys()) this.drop(number);
  }

  /** `ratio` is how many pixels of the canvas there are for one of the page. `pictures` are those of the page, by number. */
  follow(steps, ratio, pictures) {
    const gl = this.#gl;
    this.#ratio = ratio;
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    let at = 0;
    let measure; // for dashes or line-pattern in the next step
    let offset; // for line-offset in the next step
    let linePat; // for line-pattern in the next step
    const take = (count) => steps.subarray(at, at += count);
    while (at < steps.length) {
      const [step] = take(1);
      if (step === CLEAR) {
        gl.clearColor(...take(4));
        gl.clear(gl.COLOR_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
      } else if (step === COVER) {
        gl.disable(gl.STENCIL_TEST);
        this.#draw(COVER, this.#square, gl.TRIANGLE_STRIP, 0, 4, { color: take(4), matrix: WHOLE_SCREEN });
      } else if (step === TILE) {
        const [mark] = take(1);
        gl.enable(gl.STENCIL_TEST);
        gl.colorMask(false, false, false, false);
        gl.stencilFunc(gl.ALWAYS, mark, 255);
        gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE);
        this.#draw(COVER, this.#square, gl.TRIANGLE_STRIP, 0, 4, { color: WHOLE.subarray(0, 4), matrix: take(16) });
        gl.colorMask(true, true, true, true);
      } else if (step === NO_TILES) {
        gl.clear(gl.STENCIL_BUFFER_BIT);
      } else if (step === TRIANGLES || step === EDGES || step === LINES) {
        const [shape, first, count, mark] = take(4);
        this.#stayInside(mark);
        const looks = { color: take(4), sizes: step === LINES ? take(4) : undefined, matrix: take(16), measure, offset, linePat };
        this.#draw(step, this.#shapes.get(shape), step === EDGES ? gl.LINES : gl.TRIANGLES, first, count, looks);
        measure = offset = linePat = undefined;
      } else if (step === TABLE) {
        const [shape, layer, count] = take(3);
        this.#fillTable(this.#shapes.get(shape).tables, layer, take(count));
      } else if (step === TRIANGLES_BY || step === EDGES_BY || step === LINES_BY || step === CIRCLES_BY) {
        const [number, first, count, mark, layer] = take(5);
        this.#stayInside(mark);
        const shape = this.#shapes.get(number);
        gl.bindTexture(gl.TEXTURE_2D, shape.tables.get(layer));
        this.#draw(step, shape, step === EDGES_BY ? gl.LINES : gl.TRIANGLES, first, count, { matrix: take(16), measure, offset, linePat });
        measure = offset = linePat = undefined;
      } else if (step === PATTERN || step === PATTERN_BY) {
        const [number, first, count, mark] = take(4);
        this.#stayInside(mark);
        const shape = number < 0 ? this.#square : this.#shapes.get(number);
        if (step === PATTERN_BY) gl.bindTexture(gl.TEXTURE_2D, shape.tables.get(take(1)[0]));
        const raw = step === PATTERN ? take(13) : undefined;
        const looks = raw ? [...raw.subarray(0, 4), raw[6], raw[7], raw[8], 0, ...raw.subarray(9, 13)] : undefined;
        this.#draw(step, shape, number < 0 ? gl.TRIANGLE_STRIP : gl.TRIANGLES, first, count, { looks, scale: raw ? raw.subarray(4, 6) : take(2), matrix: take(16), patAtlas: true });
      } else if (step === SQUARES || step === SQUARES_BY) {
        const [number, first, count, mark, atlas, parts, shown] = take(7);
        this.#stayInside(mark);
        const shape = this.#shapes.get(number);
        if (step === SQUARES_BY) gl.bindTexture(gl.TEXTURE_2D, shape.tables.get(take(1)[0]));
        const looks = step === SQUARES ? take(12) : undefined;
        this.#draw(step, shape, gl.TRIANGLES, first, count, { looks, matrix: take(16), atlas: this.#atlases[atlas], parts, shown: shape.tables.get(shown) });
      } else if (step === CIRCLES) {
        const [shape, first, count, mark] = take(4);
        this.#stayInside(mark);
        this.#draw(step, this.#shapes.get(shape), gl.TRIANGLES, first, count, { looks: take(12), matrix: take(16) });
      } else if (step === ATLAS) {
        const [which] = take(1);
        this.#atlases[which].resize(...take(2));
      } else if (step === PUT) {
        const [picture] = take(1);
        this.#atlases[0].put(pictures.get(picture), ...take(6));
      } else if (step === PUT_LETTER) {
        const [x, y, width, height] = take(4);
        this.#atlases[1].putLetter(x, y, width, height, take(width * height));
      } else if (step === TIME) {
        this.#time = take(2);
      } else if (step === DASHES) {
        const pattern = take(3);
        this.#dashes = { pattern, ends: take(2 * pattern[2]) };
      } else if (step === DASHED) {
        [measure] = take(1);
      } else if (step === OFFSET) {
        const [by, value] = take(2);
        offset = by ? true : value;
      } else if (step === LINE_PAT) {
        const [by, m] = take(2);
        measure = m;
        linePat = by ? true : take(6);
      } else {
        throw new Error(`there is no drawing step ${step}`);
      }
    }
  }

  /** Draws only where the tile with this mark is, or everywhere for 0. */
  #stayInside(mark) {
    const gl = this.#gl;
    if (mark === 0) return gl.disable(gl.STENCIL_TEST);
    gl.enable(gl.STENCIL_TEST);
    gl.stencilFunc(gl.EQUAL, mark, 255);
    gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP);
  }

  /** Puts the looks of all groups in the table of a layer. */
  #fillTable(tables, layer, looks) {
    const gl = this.#gl;
    if (!tables.has(layer)) tables.set(layer, gl.createTexture());
    gl.bindTexture(gl.TEXTURE_2D, tables.get(layer));
    // Only whole rows can be sent, so the last one is filled up.
    const width = Math.min(looks.length / 4, ROW);
    const height = Math.ceil(looks.length / 4 / width);
    const all = new Float32Array(4 * width * height);
    all.set(looks);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, width, height, 0, gl.RGBA, gl.FLOAT, all);
    for (const side of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, side, gl.NEAREST);
  }

  /** With `measure`, lines have the dashes that came last. */
  #draw(step, { list }, kind, first, count, { matrix, color, sizes, looks, measure, offset, linePat, scale, patAtlas, atlas, parts, shown }) {
    const gl = this.#gl;
    const pat = linePat !== undefined;
    const { program, places } = this.#program(step, measure !== undefined && !pat, offset !== undefined, pat);
    gl.useProgram(program);
    gl.bindVertexArray(list);
    gl.uniformMatrix4fv(places.matrix, false, matrix);
    gl.uniform2f(places.size, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.uniform1f(places.ratio, this.#ratio);
    if (patAtlas || pat) {
      this.#atlases[0].bind();
      gl.activeTexture(gl.TEXTURE0);
      gl.uniform1i(places.atlas, 1);
    }
    if (scale) gl.uniform2fv(places.scale, scale);
    if (atlas) {
      atlas.bind();
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, shown);
      gl.uniform1i(places.shown, 2);
      gl.activeTexture(gl.TEXTURE0);
      gl.uniform1i(places.atlas, 1);
      gl.uniform1i(places.parts, parts);
      gl.uniform2fv(places.time, this.#time);
    }
    if (color) gl.uniform4fv(places.color, color);
    if (sizes) gl.uniform4fv(places.sizes, sizes);
    if (looks) gl.uniform4fv(places.looks, looks);
    if (measure !== undefined) gl.uniform1f(places.measure, measure);
    if (measure !== undefined && !pat) {
      gl.uniform3fv(places.pattern, this.#dashes.pattern);
      if (this.#dashes.ends.length) gl.uniform2fv(places.dashes, this.#dashes.ends);
    }
    if (pat && typeof linePat !== "boolean") gl.uniform4fv(places.rect, linePat.subarray(0, 4));
    if (typeof offset === "number") gl.uniform1f(places.offset, offset);
    gl.drawArrays(kind, first, count);
  }

  #points(each, points) {
    const gl = this.#gl;
    const list = gl.createVertexArray();
    const buffer = gl.createBuffer();
    gl.bindVertexArray(list);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, points, gl.STATIC_DRAW);
    for (let from = 0; from < each; from += 2) {
      // A single number at the end is the group.
      const [place, count] = from + 1 < each ? [from / 2, 2] : [INPUTS.indexOf("group"), 1];
      gl.enableVertexAttribArray(place);
      gl.vertexAttribPointer(place, count, gl.FLOAT, false, 4 * each, 4 * from);
    }
    return { list, buffer, tables: new Map() };
  }

  /** The program for a step. The first time, the graphics card has to prepare it. */
  #program(step, dashed, shifted, pat) {
    const name = `${step} ${dashed} ${shifted} ${pat}`;
    if (this.#programs[name]) return this.#programs[name];
    const gl = this.#gl;
    const [place, paint, ...defined] = PROGRAMS[step];
    if (dashed) defined.push("DASH");
    if (shifted) defined.push("SHIFT");
    if (pat) defined.push("PAT");
    const start = ["#version 300 es", `#define ROW ${ROW}`, ...defined.map((what) => `#define ${what}`), ""].join("\n");
    const program = gl.createProgram();
    for (const [kind, text] of [[gl.VERTEX_SHADER, place], [gl.FRAGMENT_SHADER, paint]]) {
      const shader = gl.createShader(kind);
      gl.shaderSource(shader, start + text);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    INPUTS.forEach((name, i) => gl.bindAttribLocation(program, i, name));
    gl.linkProgram(program);
    // A lost context also fails here. It is set up again when the browser gives it back.
    if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) {
      throw new Error(`the graphics card refused a program: ${gl.getProgramInfoLog(program)}`);
    }
    const places = Object.fromEntries(UNIFORMS.map((name) => [name, gl.getUniformLocation(program, name)]));
    return this.#programs[name] = { program, places };
  }
}
