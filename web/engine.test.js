import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { Engine } from "./engine.js";

// Keeps hold of the memory, to see how much is in use.
let memory;
const { instantiate } = WebAssembly;
WebAssembly.instantiate = async (...given) => {
  const started = await instantiate(...given);
  memory = started.instance.exports.memory;
  return started;
};
const engine = await Engine.start(await readFile(new URL("../.cache/rhumb-map.wasm", import.meta.url)));

test("a color comes back from the WebAssembly", () => {
  assert.deepEqual(engine.colorFromCss("red"), [1, 0, 0, 1]);
  assert.deepEqual(engine.colorFromCss("hsla(120, 100%, 50%, 0.5)"), [0, 1, 0, 0.5]);
});

test("text that is not a color gives null", () => {
  for (const text of ["", "rouge", "#é", "\ud800"]) assert.equal(engine.colorFromCss(text), null);
});

test("memory is given back", () => {
  const long = "x".repeat(1_000_000);
  engine.colorFromCss(long);
  const before = memory.buffer.byteLength;
  for (let i = 0; i < 20; i++) engine.colorFromCss(long);
  assert.equal(memory.buffer.byteLength, before);
  assert.deepEqual(engine.colorFromCss("#00f"), [0, 0, 1, 1]);
});
