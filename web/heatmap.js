// The picture in which the points of a heat map add up. `pkg/view/heatmap.blood` says what the steps are.

function makeTexture(gl) {
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  for (const side of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, side, gl.LINEAR);
  for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, side, gl.CLAMP_TO_EDGE);
  return texture;
}
export class Heatmap {
  #gl;
  #framebuffer;
  #size;
  texture;
  ramp;
  constructor(gl) { this.#gl = gl; }
  begin(width, height) {
    const gl = this.#gl;
    const [w, h] = [Math.ceil(width / 4), Math.ceil(height / 4)];
    if (!this.texture || this.#size[0] !== w || this.#size[1] !== h) {
      if (this.texture) gl.deleteTexture(this.texture);
      this.#size = [w, h];
      this.texture = makeTexture(gl);
      const float = Boolean(gl.getExtension("EXT_color_buffer_float") || gl.getExtension("EXT_color_buffer_half_float"));
      gl.texImage2D(gl.TEXTURE_2D, 0, float ? gl.RGBA16F : gl.RGBA8, w, h, 0, gl.RGBA, float ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null);
    }
    if (!this.#framebuffer) this.#framebuffer = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.#framebuffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.texture, 0);
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.disable(gl.STENCIL_TEST);
    gl.disable(gl.DEPTH_TEST);
  }
  colors(bytes) {
    if (!this.ramp) this.ramp = makeTexture(this.#gl);
    else this.#gl.bindTexture(this.#gl.TEXTURE_2D, this.ramp);
    this.#gl.texImage2D(this.#gl.TEXTURE_2D, 0, this.#gl.RGBA8, 256, 1, 0, this.#gl.RGBA, this.#gl.UNSIGNED_BYTE, bytes);
  }
  forget() {
    this.#gl.deleteTexture(this.texture ?? null);
    this.#gl.deleteFramebuffer(this.#framebuffer ?? null);
    this.#gl.deleteTexture(this.ramp ?? null);
    this.texture = this.ramp = this.#framebuffer = undefined;
  }
}
