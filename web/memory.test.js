import assert from "node:assert/strict";
import { test } from "node:test";
import { Memory } from "./memory.js";

/** Stands in for the WebAssembly exports: lends one address, and once trapped refuses any call, as Blood's does. */
function standIn() {
  const freed = [];
  const wasm = {
    memory: { buffer: new ArrayBuffer(64) },
    trapped: false,
    blood_alloc() {
      if (this.trapped) throw new Error("retired");
      return 8;
    },
    blood_free(at, room) {
      if (this.trapped) throw new Error("retired");
      freed.push([at, room]);
    },
  };
  return { wasm, freed };
}

test("lent memory is given back after use", () => {
  const { wasm, freed } = standIn();
  assert.equal(new Memory(wasm).lend(5, (at) => at), 8);
  assert.deepEqual(freed, [[8, 5]]);
});

test("after a trap the trap is the error seen, and nothing is freed", () => {
  const { wasm, freed } = standIn();
  const memory = new Memory(wasm);
  const trap = new WebAssembly.RuntimeError("unreachable");
  assert.throws(() => memory.lend(5, () => {
    wasm.trapped = true;
    throw trap;
  }), (error) => error === trap);
  assert.deepEqual(freed, []);
});
