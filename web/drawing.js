// Follows the drawing steps from the WebAssembly with WebGL. `pkg/view/drawing.blood` says what each step means.

const [CLEAR, COVER, TILE, NO_TILES, TRIANGLES, EDGES, LINES, TABLE, TRIANGLES_BY, EDGES_BY, LINES_BY] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
const ROW = 1024; // How many colors there are in a row of a table, at most. A group has two.

// With `BY`, colors and sizes come from a table, where each group of features has two places. `BY` says which has the color.
const GIVEN = `
#ifdef BY
  uniform highp sampler2D table;
  in float group;
  flat out highp vec4 color;
  flat out highp vec3 sizes;
  highp vec4 look(int i) { int at = int(group) * 2 + i; return texelFetch(table, ivec2(at % ROW, at / ROW), 0); }
#else
  uniform vec3 sizes;
#endif
`;
const TAKEN = `
#ifdef BY
  flat in highp vec4 color;
  flat in highp vec3 sizes;
#else
  uniform vec4 color;
  uniform highp vec3 sizes;
#endif
`;
const LOOK = `
#ifdef BY
  color = look(BY);
  sizes = look(1).xyz;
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

// `sizes` is how far a line goes to each side, how far the gap in it goes, and the blur, in pixels of the page. A line goes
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
void main() {
${LOOK}
  float reach = sizes.x + 0.5 / ratio;
  gl_Position = matrix * vec4(point, 0, 1);
  gl_Position.xy += beside * vec2(1, -1) * reach * 2.0 * ratio / size * gl_Position.w;
  away = around * reach;
}`;
const LINE = `
precision highp float;
${TAKEN}
uniform float ratio;
in vec2 away;
out vec4 result;
void main() {
  float from = length(away);
  float soft = sizes.z + 1.0 / ratio;
  float inner = sizes.y > 0.0 ? sizes.y + 0.5 / ratio : 0.0;
  float outer = sizes.x + 0.5 / ratio;
  result = color * clamp(min(from - inner + soft, outer - from) / soft, 0.0, 1.0);
}`;

const GROUP = 3; // Where the programs find the group of a point. An odd number comes last in a point.
const SQUARE = new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]);
const WHOLE_SCREEN = new Float32Array([2, 0, 0, 0, 0, 2, 0, 0, 0, 0, 1, 0, -1, -1, 0, 1]);

export class Drawing {
  #gl;
  #plain;
  #soft;
  #line;
  #by; // The programs that take the looks from a table. Most maps start without them.
  #ratio;
  #square;
  #shapes = new Map(); // number of a shape to where its points are, and its tables

  constructor(gl) {
    this.#gl = gl;
    this.#plain = this.#program(PLACE, PLAIN);
    this.#soft = this.#program(PLACE, SOFT);
    this.#line = this.#program(BESIDE, LINE);
    this.#square = this.#points(2, SQUARE);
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

  /** `ratio` is how many pixels of the canvas there are for one of the page. */
  follow(steps, ratio) {
    const gl = this.#gl;
    this.#ratio = ratio;
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    let at = 0;
    const take = (count) => steps.subarray(at, at += count);
    while (at < steps.length) {
      const [step] = take(1);
      if (step === CLEAR) {
        gl.clearColor(...take(4));
        gl.clear(gl.COLOR_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
      } else if (step === COVER) {
        gl.disable(gl.STENCIL_TEST);
        this.#draw(this.#plain, this.#square, gl.TRIANGLE_STRIP, 0, 4, take(4), WHOLE_SCREEN);
      } else if (step === TILE) {
        const [mark] = take(1);
        gl.enable(gl.STENCIL_TEST);
        gl.colorMask(false, false, false, false);
        gl.stencilFunc(gl.ALWAYS, mark, 255);
        gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE);
        this.#draw(this.#plain, this.#square, gl.TRIANGLE_STRIP, 0, 4, SQUARE.subarray(0, 4), take(16));
        gl.colorMask(true, true, true, true);
      } else if (step === NO_TILES) {
        gl.clear(gl.STENCIL_BUFFER_BIT);
      } else if (step === TRIANGLES || step === EDGES || step === LINES) {
        const [shape, first, count, mark] = take(4);
        this.#stayInside(mark);
        const program = { [TRIANGLES]: this.#plain, [EDGES]: this.#soft, [LINES]: this.#line }[step];
        const color = take(4);
        const sizes = step === LINES ? take(3) : undefined;
        this.#draw(program, this.#shapes.get(shape), step === EDGES ? gl.LINES : gl.TRIANGLES, first, count, color, take(16), sizes);
      } else if (step === TABLE) {
        const [shape, layer, groups] = take(3);
        this.#fillTable(this.#shapes.get(shape).tables, layer, take(8 * groups));
      } else if (step === TRIANGLES_BY || step === EDGES_BY || step === LINES_BY) {
        const [number, first, count, mark, layer] = take(5);
        this.#stayInside(mark);
        this.#by ??= { [TRIANGLES_BY]: this.#program(PLACE, PLAIN, 0), [EDGES_BY]: this.#program(PLACE, SOFT, 1), [LINES_BY]: this.#program(BESIDE, LINE, 0) };
        const shape = this.#shapes.get(number);
        gl.bindTexture(gl.TEXTURE_2D, shape.tables.get(layer));
        this.#draw(this.#by[step], shape, step === EDGES_BY ? gl.LINES : gl.TRIANGLES, first, count, undefined, take(16));
      } else {
        throw new Error(`there is no drawing step ${step}`);
      }
    }
  }

  /** Draws only where the tile with this mark is. */
  #stayInside(mark) {
    const gl = this.#gl;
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

  #draw({ program, places }, { list }, kind, first, count, color, matrix, sizes) {
    const gl = this.#gl;
    gl.useProgram(program);
    gl.bindVertexArray(list);
    gl.uniformMatrix4fv(places.matrix, false, matrix);
    gl.uniform2f(places.size, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.uniform1f(places.ratio, this.#ratio);
    if (color) gl.uniform4fv(places.color, color);
    if (sizes) gl.uniform3fv(places.sizes, sizes);
    gl.drawArrays(kind, first, count);
  }

  #points(each, points) {
    const gl = this.#gl;
    const list = gl.createVertexArray();
    const buffer = gl.createBuffer();
    gl.bindVertexArray(list);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, points, gl.STATIC_DRAW);
    for (let i = 0; i < each >> 1; i++) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, 2, gl.FLOAT, false, 4 * each, 8 * i);
    }
    if (each % 2) {
      gl.enableVertexAttribArray(GROUP);
      gl.vertexAttribPointer(GROUP, 1, gl.FLOAT, false, 4 * each, 4 * (each - 1));
    }
    return { list, buffer, tables: new Map() };
  }

  #program(place, paint, by) {
    const gl = this.#gl;
    const start = `#version 300 es\n#define ROW ${ROW}\n${by === undefined ? "" : `#define BY ${by}\n`}`;
    const program = gl.createProgram();
    for (const [kind, text] of [[gl.VERTEX_SHADER, place], [gl.FRAGMENT_SHADER, paint]]) {
      const shader = gl.createShader(kind);
      gl.shaderSource(shader, start + text);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    ["point", "beside", "around", "group"].forEach((name, i) => gl.bindAttribLocation(program, i, name));
    gl.linkProgram(program);
    // A lost context also fails here. It is set up again when the browser gives it back.
    if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) {
      throw new Error(`the graphics card refused a program: ${gl.getProgramInfoLog(program)}`);
    }
    const places = Object.fromEntries(["matrix", "size", "color", "sizes", "ratio"].map((name) => [name, gl.getUniformLocation(program, name)]));
    return { program, places };
  }
}
