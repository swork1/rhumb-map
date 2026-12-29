// The pictures with all icons and all letters on the graphics card.

export class Atlas {
  #gl;
  #texture;
  #kind;

  /** The one for letters has only an alpha for each pixel. */
  constructor(gl, letters) {
    this.#gl = gl;
    this.#kind = letters ? gl.ALPHA : gl.RGBA;
  }

  /** Starts over with an empty one. */
  resize(width, height) {
    const gl = this.#gl;
    gl.deleteTexture(this.#texture ?? null);
    this.#texture = gl.createTexture();
    this.bind();
    gl.texImage2D(gl.TEXTURE_2D, 0, this.#kind, width, height, 0, this.#kind, gl.UNSIGNED_BYTE, null);
    for (const side of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, side, gl.LINEAR);
    gl.activeTexture(gl.TEXTURE0);
  }

  /** Puts a piece of a picture in it. */
  put({ data, width: whole }, fromX, fromY, width, height, x, y) {
    const gl = this.#gl;
    this.bind();
    const how = { UNPACK_ROW_LENGTH: whole, UNPACK_SKIP_PIXELS: fromX, UNPACK_SKIP_ROWS: fromY, UNPACK_PREMULTIPLY_ALPHA_WEBGL: true };
    for (const [name, value] of Object.entries(how)) gl.pixelStorei(gl[name], value);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, width, height, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(data.buffer, data.byteOffset, data.length));
    for (const name of Object.keys(how)) gl.pixelStorei(gl[name], 0);
    gl.activeTexture(gl.TEXTURE0);
  }

  /** Puts a letter in it. */
  putLetter(x, y, width, height, pixels) {
    const gl = this.#gl;
    this.bind();
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, width, height, this.#kind, gl.UNSIGNED_BYTE, Uint8Array.from(pixels));
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.activeTexture(gl.TEXTURE0);
  }

  /** The tables of looks are in the first place for textures, and this is in the second. */
  bind() {
    this.#gl.activeTexture(this.#gl.TEXTURE1);
    this.#gl.bindTexture(this.#gl.TEXTURE_2D, this.#texture);
  }
}
