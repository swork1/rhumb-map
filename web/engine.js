// Starts the WebAssembly, and passes text and numbers in and out of it. `wasm/exports.blood` has the other side.
// Everything after the start is immediate, because a page may ask a new map something on the next line.

const file = new URL("./rhumb-map.wasm", import.meta.url);
const { instance } = await WebAssembly.instantiate(await (await fetch(file)).arrayBuffer());
const wasm = instance.exports; // For all maps: browsers have room for only about a hundred of these.
wasm.__wasm_call_ctors?.();

/** The part of one map that is in the WebAssembly. */
export class Engine {
  #map;

  /** Without a zoom, the map starts where its style says. */
  constructor(zoom) {
    this.#map = wasm.map_new(zoom ?? NaN);
  }

  /** Forgets the map. After this, nothing else here may be called. */
  remove() {
    wasm.map_remove(this.#map);
  }

  /** Returns `{ error, unsupported }`: why the style was refused, or "", and what cannot be drawn yet. */
  setStyle(json) {
    const length = this.#withText(json, (at, size) => wasm.map_set_style(this.#map, at, size) >>> 0);
    return this.#withMemory(length, (at) => {
      wasm.map_answer(this.#map, at, length);
      return JSON.parse(new TextDecoder().decode(new Uint8Array(wasm.memory.buffer, at, length)));
    });
  }

  /** Red, green, blue and alpha of what is behind everything else. The first three are multiplied by alpha. */
  background() {
    return this.#withMemory(16, (at) => {
      wasm.map_background(this.#map, at, 4);
      return [...new Float32Array(wasm.memory.buffer, at, 4)];
    });
  }

  #withText(text, use) {
    const bytes = new TextEncoder().encode(text);
    return this.#withMemory(bytes.length, (at) => {
      new Uint8Array(wasm.memory.buffer, at, bytes.length).set(bytes);
      return use(at, bytes.length);
    });
  }

  /** Lends some memory of the WebAssembly to `use`. It can move when it grows, so make views of it only when needed. */
  #withMemory(size, use) {
    const room = Math.max(size, 1);
    const at = wasm.blood_alloc(room, 16) >>> 0;
    if (at === 0) throw new RangeError("out of memory");
    try {
      return use(at);
    } finally {
      wasm.blood_free(at, room);
    }
  }
}
