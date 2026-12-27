// Follows the drawing steps from the WebAssembly with WebGL. `pkg/view/drawing.blood` says what each step means.

const [CLEAR, COVER, TILE, NO_TILES, TRIANGLES, EDGES] = [1, 2, 3, 4, 5, 6];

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

const SQUARE = new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]);
const WHOLE_SCREEN = new Float32Array([2, 0, 0, 0, 0, 2, 0, 0, 0, 0, 1, 0, -1, -1, 0, 1]);

export class Drawing {
  #gl;
  #plain;
  #soft;
  #square;
  #shapes = new Map(); // number of a shape to where its points are

  constructor(gl) {
    this.#gl = gl;
    this.#plain = this.#program(PLAIN);
    this.#soft = this.#program(SOFT);
    this.#square = this.#points(SQUARE);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); // The colors are multiplied by alpha already.
  }

  add(number, points) {
    this.#shapes.set(number, this.#points(points));
  }

  /** Lets go of all shapes. */
  forget() {
    for (const { buffer, list } of this.#shapes.values()) {
      this.#gl.deleteBuffer(buffer);
      this.#gl.deleteVertexArray(list);
    }
    this.#shapes.clear();
  }

  follow(steps) {
    const gl = this.#gl;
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
      } else if (step === TRIANGLES || step === EDGES) {
        const [shape, first, count, mark] = take(4);
        gl.enable(gl.STENCIL_TEST);
        gl.stencilFunc(gl.EQUAL, mark, 255);
        gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP);
        const [program, kind] = step === TRIANGLES ? [this.#plain, gl.TRIANGLES] : [this.#soft, gl.LINES];
        this.#draw(program, this.#shapes.get(shape), kind, first, count, take(4), take(16));
      } else {
        throw new Error(`there is no drawing step ${step}`);
      }
    }
  }

  #draw({ program, places }, { list }, kind, first, count, color, matrix) {
    const gl = this.#gl;
    gl.useProgram(program);
    gl.bindVertexArray(list);
    gl.uniformMatrix4fv(places.matrix, false, matrix);
    gl.uniform2f(places.size, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.uniform4fv(places.color, color);
    gl.drawArrays(kind, first, count);
  }

  #points(points) {
    const gl = this.#gl;
    const list = gl.createVertexArray();
    const buffer = gl.createBuffer();
    gl.bindVertexArray(list);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, points, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    return { list, buffer };
  }

  #program(paint) {
    const gl = this.#gl;
    const program = gl.createProgram();
    for (const [kind, text] of [[gl.VERTEX_SHADER, PLACE], [gl.FRAGMENT_SHADER, paint]]) {
      const shader = gl.createShader(kind);
      gl.shaderSource(shader, text);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.bindAttribLocation(program, 0, "point");
    gl.linkProgram(program);
    // A lost context also fails here. It is set up again when the browser gives it back.
    if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) {
      throw new Error(`the graphics card refused a program: ${gl.getProgramInfoLog(program)}`);
    }
    const places = Object.fromEntries(["matrix", "size", "color"].map((name) => [name, gl.getUniformLocation(program, name)]));
    return { program, places };
  }
}
