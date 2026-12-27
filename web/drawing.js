// Follows the drawing steps from the WebAssembly with WebGL. `pkg/view/drawing.blood` says what each step means.

const [CLEAR, COVER, TILE, NO_TILES, TRIANGLES, EDGES, LINES] = [1, 2, 3, 4, 5, 6, 7];

const PLACE = `#version 300 es
uniform mat4 matrix;
uniform vec2 size;
in vec2 point;
out highp vec2 exact;
void main() {
  gl_Position = matrix * vec4(point, 0, 1);
  exact = (gl_Position.xy / gl_Position.w * 0.5 + 0.5) * size;
}`;
const PLAIN = `#version 300 es
precision mediump float;
uniform vec4 color;
out vec4 result;
void main() { result = color; }`;
// WebGL draws lines with hard steps. A pixel gets fainter the further its middle is from the exact line.
const SOFT = `#version 300 es
precision highp float;
uniform vec4 color;
in vec2 exact;
out vec4 result;
void main() { result = color * (1.0 - smoothstep(0.0, 1.0, distance(exact, gl_FragCoord.xy))); }`;

// `sizes` is how far a line goes to each side, how far the gap in it goes, and the blur, in pixels of the page. A line goes
// on for half a pixel of the screen, and fades out over a whole one.
const BESIDE = `#version 300 es
uniform mat4 matrix;
uniform vec2 size;
uniform float ratio;
uniform vec3 sizes;
in vec2 point;
in vec2 beside;
in vec2 around;
out highp vec2 away;
void main() {
  float reach = sizes.x + 0.5 / ratio;
  gl_Position = matrix * vec4(point, 0, 1);
  gl_Position.xy += beside * vec2(1, -1) * reach * 2.0 * ratio / size * gl_Position.w;
  away = around * reach;
}`;
const LINE = `#version 300 es
precision highp float;
uniform vec4 color;
uniform vec3 sizes;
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

const SQUARE = new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]);
const WHOLE_SCREEN = new Float32Array([2, 0, 0, 0, 0, 2, 0, 0, 0, 0, 1, 0, -1, -1, 0, 1]);

export class Drawing {
  #gl;
  #plain;
  #soft;
  #line;
  #ratio;
  #square;
  #shapes = new Map(); // number of a shape to where its points are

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
    const { buffer, list } = this.#shapes.get(number);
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
        gl.enable(gl.STENCIL_TEST);
        gl.stencilFunc(gl.EQUAL, mark, 255);
        gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP);
        const program = { [TRIANGLES]: this.#plain, [EDGES]: this.#soft, [LINES]: this.#line }[step];
        const color = take(4);
        const sizes = step === LINES ? take(3) : undefined;
        this.#draw(program, this.#shapes.get(shape), step === EDGES ? gl.LINES : gl.TRIANGLES, first, count, color, take(16), sizes);
      } else {
        throw new Error(`there is no drawing step ${step}`);
      }
    }
  }

  #draw({ program, places }, { list }, kind, first, count, color, matrix, sizes) {
    const gl = this.#gl;
    gl.useProgram(program);
    gl.bindVertexArray(list);
    gl.uniformMatrix4fv(places.matrix, false, matrix);
    gl.uniform2f(places.size, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.uniform4fv(places.color, color);
    if (sizes) {
      gl.uniform3fv(places.sizes, sizes);
      gl.uniform1f(places.ratio, this.#ratio);
    }
    gl.drawArrays(kind, first, count);
  }

  #points(each, points) {
    const gl = this.#gl;
    const list = gl.createVertexArray();
    const buffer = gl.createBuffer();
    gl.bindVertexArray(list);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, points, gl.STATIC_DRAW);
    for (let i = 0; i < each / 2; i++) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, 2, gl.FLOAT, false, 4 * each, 8 * i);
    }
    return { list, buffer };
  }

  #program(place, paint) {
    const gl = this.#gl;
    const program = gl.createProgram();
    for (const [kind, text] of [[gl.VERTEX_SHADER, place], [gl.FRAGMENT_SHADER, paint]]) {
      const shader = gl.createShader(kind);
      gl.shaderSource(shader, text);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    ["point", "beside", "around"].forEach((name, i) => gl.bindAttribLocation(program, i, name));
    gl.linkProgram(program);
    // A lost context also fails here. It is set up again when the browser gives it back.
    if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) {
      throw new Error(`the graphics card refused a program: ${gl.getProgramInfoLog(program)}`);
    }
    const places = Object.fromEntries(["matrix", "size", "color", "sizes", "ratio"].map((name) => [name, gl.getUniformLocation(program, name)]));
    return { program, places };
  }
}
