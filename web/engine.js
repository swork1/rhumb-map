// Starts the WebAssembly, and passes text and numbers in and out of it. `wasm/exports.blood` has the other side.
// Everything after the start is immediate, because a page may ask a new map something on the next line.

const file = new URL("./rhumb-map.wasm", import.meta.url);
const module = await WebAssembly.compile(await (await fetch(file)).arrayBuffer());

/** The part of one map that is in the WebAssembly. */
export class Engine {
  #wasm;
  #map;

  /** Without a zoom, the map starts where its style says. */
  constructor(zoom) {
    this.#wasm = new WebAssembly.Instance(module).exports;
    this.#wasm.__wasm_call_ctors?.();
    this.#map = this.#wasm.map_new(zoom ?? NaN);
  }

  /** Returns `{ error, unsupported }`: why the style was refused, or "", and what cannot be drawn yet. */
  setStyle(json) {
    const length = this.#withText(json, (at, size) => this.#wasm.map_set_style(this.#map, at, size) >>> 0);
    return this.#withMemory(length, (at) => {
      this.#wasm.map_answer(this.#map, at, length);
      return JSON.parse(new TextDecoder().decode(new Uint8Array(this.#wasm.memory.buffer, at, length)));
    });
  }

  /** Red, green, blue and alpha of what is behind everything else. The first three are multiplied by alpha. */
  background() {
    return this.#withMemory(16, (at) => {
      this.#wasm.map_background(this.#map, at, 4);
      return [...new Float32Array(this.#wasm.memory.buffer, at, 4)];
    });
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
