// Lends memory of a WebAssembly to JavaScript, to pass texts, bytes and numbers.

export class Memory {
  #wasm;
  #trapped = false;

  constructor(wasm) { this.#wasm = wasm; }

  /** Lends so many bytes to `use`. They can move when the memory grows, so make views of them only when needed. */
  lend(size, use) {
    const room = Math.max(size, 1);
    const at = this.#wasm.blood_alloc(room, 16) >>> 0;
    if (at === 0) throw new RangeError("out of memory");
    let failed = false;
    try {
      return use(at);
    } catch (error) {
      failed = true;
      if (error instanceof WebAssembly.RuntimeError) this.#trapped = true;
      throw error;
    } finally {
      // A WebAssembly that trapped is retired and refuses blood_free too, so let the first error through untouched.
      if (!this.#trapped) {
        if (failed) {
          try { this.#wasm.blood_free(at, room); } catch { this.#trapped = true; }
        } else {
          this.#wasm.blood_free(at, room);
        }
      }
    }
  }

  withText(text, use) { return this.withBytes(new TextEncoder().encode(text), use); }

  withBytes(bytes, use) {
    return this.lend(bytes.length, (at) => {
      new Uint8Array(this.#wasm.memory.buffer, at, bytes.length).set(bytes);
      return use(at, bytes.length);
    });
  }

  /** A copy of the bytes that `write` leaves there. */
  bytes(count, write) { return this.#read(Uint8Array, count, write); }

  text(count, write) { return new TextDecoder().decode(this.bytes(count, write)); }

  /** The same for numbers of 4 bytes. */
  numbers(count, write) { return this.#read(Float32Array, count, write); }

  /** The same for a list of points to draw, of a shape with so many. Two bytes are enough for each if there are not many points. */
  order(count, points, write) {
    return this.lend(4 * count, (at) => {
      write(at, count);
      const all = new Uint32Array(this.#wasm.memory.buffer, at, count);
      return points > 65535 ? all.slice() : Uint16Array.from(all);
    });
  }

  /** The same for numbers of 8 bytes. */
  doubles(count, write) { return [...this.#read(Float64Array, count, write)]; }

  #read(Kind, count, write) {
    return this.lend(Kind.BYTES_PER_ELEMENT * count, (at) => {
      write(at, count);
      return new Kind(this.#wasm.memory.buffer, at, count).slice();
    });
  }
}
