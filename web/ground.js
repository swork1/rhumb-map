// Pictures of the ground, and drawing them over hills. `pkg/view/ground/drape.blood` says how.

import { makeProgram } from "./programs.js";
import { giveSky } from "./sky.js";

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
  frame;
  #slopes; // where slopes are drawn
  #marks; // which tile each pixel of a picture belongs to
  #side = 0;
  #program;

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
    this.frame ??= gl.createFramebuffer();
    this.#marks ??= gl.createRenderbuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.frame);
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

  /** Makes an empty table for the slopes of a tile, so many on a side. What is drawn next goes into it. */
  beginSlopes(side) {
    const gl = this.#gl;
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RG8, side, side);
    for (const wrap of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, wrap, gl.CLAMP_TO_EDGE);
    this.#slopes ??= gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.#slopes);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    gl.viewport(0, 0, side, side);
    return texture;
  }

  /** `net` has the heights, and `order` says which points to draw. */
  drape(texture, net, order, count, points, part, matrix, sky) {
    const gl = this.#gl;
    const { program, places } = this.#program ??= makeProgram(gl, "ground");
    gl.useProgram(program);
    gl.disable(gl.STENCIL_TEST);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.bindVertexArray(net.list);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, order.turns);
    gl.uniformMatrix4fv(places.matrix, false, matrix);
    gl.uniform1i(places.points, points);
    gl.uniform3fv(places.part, part);
    giveSky(gl, places, sky);
    gl.drawElements(gl.TRIANGLES, count, order.wide ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT, 0);
    gl.disable(gl.DEPTH_TEST);
  }
}
