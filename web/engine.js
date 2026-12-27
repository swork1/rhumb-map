// Starts the WebAssembly, and passes text and numbers in and out of it. `wasm/exports.blood` has the other side.

export class Engine {
  #wasm;

  /** @param {BufferSource} bytes the WebAssembly file */
  static async start(bytes) {
    const engine = new Engine();
    const { instance } = await WebAssembly.instantiate(bytes);
    engine.#wasm = instance.exports;
    engine.#wasm.__wasm_call_ctors?.();
    return engine;
  }

  /** Red, green, blue and alpha from 0 to 1, or null when the text is not a color. */
  colorFromCss(text) {
    return this.#withText(text, (at, length) =>
      this.#withMemory(16, (parts) =>
        this.#wasm.color_from_css(at, length, parts, 4)
          ? [...new Float32Array(this.#wasm.memory.buffer, parts, 4)]
          : null));
  }

  #withText(text, use) {
    const bytes = new TextEncoder().encode(text);
    return this.#withMemory(bytes.length, (at) => {
      new Uint8Array(this.#wasm.memory.buffer, at, bytes.length).set(bytes);
      return use(at, bytes.length);
    });
  }

  /** Lends some memory of the WebAssembly to `use`. It can move when it grows, so make views of it only when needed. */
  #withMemory(size, use) {
    const room = Math.max(size, 1);
    const at = this.#wasm.blood_alloc(room, 16) >>> 0;
    if (at === 0) throw new RangeError("out of memory");
    try {
      return use(at);
    } finally {
      this.#wasm.blood_free(at, room);
    }
  }
}
