// The other thread: it has a WebAssembly of its own, does one job after another, and remembers nothing of them.

import { Memory } from "./memory.js";

let start; // of the WebAssembly, which comes first

onmessage = async ({ data }) => {
  if (data instanceof WebAssembly.Module) {
    start = WebAssembly.instantiate(data).then(({ exports }) => { exports.__wasm_call_ctors?.(); return exports; });
    return;
  }
  const wasm = await start;
  const memory = new Memory(wasm);
  const done = memory.withBytes(data, (at, size) => wasm.job_do(at, size));
  const answer = memory.text(wasm.job_size(done) >>> 0, (at, size) => wasm.job_answer(done, at, size));
  const shapes = JSON.parse(answer).shapes.map(({ each, length, order }, i) => ({
    points: memory.numbers(length, (at, size) => wasm.job_shape(done, i, at, size)),
    order: memory.order(order, length / each, (at, size) => wasm.job_order(done, i, at, size)),
  }));
  wasm.job_remove(done);
  postMessage({ answer, shapes }, shapes.flatMap(({ points, order }) => [points.buffer, order.buffer]));
};
