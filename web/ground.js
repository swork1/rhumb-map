// Pictures of the ground, and drawing them over hills. `pkg/view/ground/drape.blood` says how.

import { FOG, giveSky } from "./sky.js";

const PLACE = `#version 300 es
uniform mat4 matrix;
uniform int points; // on each side of the net, with the ones that hang down
in float height;
out highp vec2 at;
void main() {
  at = vec2(clamp(ivec2(gl_VertexID % points, gl_VertexID / points) - 1, 0, points - 3)) / float(points - 3);
  gl_Position = matrix * vec4(at, height, 1);
}`;
const PAINT = `#version 300 es
precision highp float;
uniform sampler2D picture;
uniform highp vec3 part; // what of it to show: left, top, and how wide
in highp vec2 at;
out vec4 result;
${FOG}
void main() {
  result = texture(picture, vec2(0, 1) + vec2(1, -1) * (part.xy + at * part.z));
  if (marks.w > 0.0) {
    // The middle of the screen is 1 away.
    vec4 fog = fog_at((1.0 - gl_FragCoord.w) / from.z);
    result.rgb = mix(result.rgb, fog.rgb * result.a, fog.a);
  }
}`;
const HEIGHT = 3; // Where `drawing.js` puts a single number of a point.

const most = new WeakMap(); // by graphics card

/** Lets the picture that is in use now stay sharp when it is seen from the side. Most graphics cards can do that. */
export function sharpen(gl) {
  // Asking waits until the graphics card has done all that it was told before, so that is done once.
  if (!most.has(gl)) {
    const sides = gl.getExtension("EXT_texture_filter_anisotropic");
    most.set(gl, sides && [sides.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(sides.MAX_TEXTURE_MAX_ANISOTROPY_EXT))]);
  }
  if (most.get(gl)) gl.texParameterf(gl.TEXTURE_2D, ...most.get(gl));
}

export class Ground {
  #gl;
  #frame;
  #marks; // which tile each pixel of a picture belongs to
  #side = 0;
  #program;
  #places;

  constructor(gl) { this.#gl = gl; }

  /** Makes a square picture of this size, or uses `old`. What is drawn next goes into it. */
  begin(side, old) {
    const gl = this.#gl;
    const texture = old ?? gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    if (!old) {
      gl.texStorage2D(gl.TEXTURE_2D, Math.log2(side) + 1, gl.RGBA8, side, side);
      for (const wrap of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, wrap, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      sharpen(gl);
    }
    this.#frame ??= gl.createFramebuffer();
    this.#marks ??= gl.createRenderbuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.#frame);
    if (this.#side !== side) {
      gl.bindRenderbuffer(gl.RENDERBUFFER, this.#marks);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH24_STENCIL8, side, side);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_STENCIL_ATTACHMENT, gl.RENDERBUFFER, this.#marks);
      this.#side = side;
    }
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    gl.viewport(0, 0, side, side);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
    return texture;
  }

  /** What is drawn next goes to the screen again. */
  end(texture) {
    const gl = this.#gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.generateMipmap(gl.TEXTURE_2D);
  }

  /** Puts the heights of a tile, so many on a side, in a table, or in `old`. */
  heights(side, all, old) {
    const gl = this.#gl;
    const texture = old ?? gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, side, side, 0, gl.RED, gl.FLOAT, all);
    for (const filter of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, filter, gl.NEAREST);
    for (const wrap of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, wrap, gl.CLAMP_TO_EDGE);
    return texture;
  }

  /** Puts the slopes of a tile, so many on a side, in a two-byte table, or in `old`. */
  slopes(side, all, old) {
    const gl = this.#gl;
    const texture = old ?? gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    const bytes = new Uint8Array(side * side * 2);
    for (let i = 0; i < side * side; i++) {
      const v = all[i];
      bytes[2 * i] = v % 256;
      bytes[2 * i + 1] = Math.floor(v / 256);
    }
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG8, side, side, 0, gl.RG, gl.UNSIGNED_BYTE, bytes);
    for (const filter of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, filter, gl.LINEAR);
    for (const wrap of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, wrap, gl.CLAMP_TO_EDGE);
    return texture;
  }

  /** `net` has the heights, and `order` says which points to draw. */
  drape(texture, net, order, count, points, part, matrix, sky) {
    const gl = this.#gl;
    this.#program ??= this.#build();
    gl.useProgram(this.#program);
    gl.disable(gl.STENCIL_TEST);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.bindVertexArray(net.list);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, order.turns);
    gl.uniformMatrix4fv(this.#places.matrix, false, matrix);
    gl.uniform1i(this.#places.points, points);
    gl.uniform3fv(this.#places.part, part);
    giveSky(gl, this.#places, sky);
    gl.drawElements(gl.TRIANGLES, count, order.wide ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT, 0);
    gl.disable(gl.DEPTH_TEST);
  }

  #build() {
    const gl = this.#gl;
    const program = gl.createProgram();
    for (const [kind, text] of [[gl.VERTEX_SHADER, PLACE], [gl.FRAGMENT_SHADER, PAINT]]) {
      const shader = gl.createShader(kind);
      gl.shaderSource(shader, text);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.bindAttribLocation(program, HEIGHT, "height");
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(`the graphics card refused the ground: ${gl.getProgramInfoLog(program)}`);
    this.#places = Object.fromEntries(["matrix", "points", "part", "colors", "marks", "from"].map((name) => [name, gl.getUniformLocation(program, name)]));
    return program;
  }
}
