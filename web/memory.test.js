import assert from "node:assert/strict";
import { test } from "node:test";
import { Memory } from "./memory.js";

/** Stands in for the WebAssembly exports: lends one address, and once retired refuses any call, as Blood's does. */
function standIn() {
  const freed = [];
  const wasm = {
    memory: { buffer: new ArrayBuffer(64) },
    retired: false,
    blood_alloc() {
      if (this.retired) throw new Error("retired");
      return 8;
    },
    blood_free(at, room) {
      if (this.retired) throw new Error("retired");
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
    wasm.retired = true;
    throw trap;
  }), (error) => error === trap);
  assert.deepEqual(freed, []);
});

test("an ordinary JavaScript error still frees, and later lends free as usual", () => {
  const { wasm, freed } = standIn();
  const memory = new Memory(wasm);
  const slip = new TypeError("not a trap");
  assert.throws(() => memory.lend(5, () => { throw slip; }), (error) => error === slip);
  assert.deepEqual(freed, [[8, 5]]);
  assert.equal(memory.lend(3, (at) => at), 8);
  assert.deepEqual(freed, [[8, 5], [8, 3]]);
});

test("a failure to free while unwinding keeps the original error and retires memory", () => {
  const { wasm, freed } = standIn();
  const memory = new Memory(wasm);
  const slip = new Error("not a trap");
  assert.throws(() => memory.lend(5, () => {
    wasm.retired = true;
    throw slip;
  }), (error) => error === slip);
  assert.deepEqual(freed, []);
  wasm.retired = false;
  assert.equal(memory.lend(3, (at) => at), 8);
  assert.deepEqual(freed, []);
});
