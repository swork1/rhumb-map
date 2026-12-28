import assert from "node:assert/strict";
import { test } from "node:test";
import { Uploads } from "./uploads.js";

/** Two jobs with these shapes, and a canvas that keeps what it gets. */
function start(useful = true) {
  const shapes = new Map();
  const done = [];
  const canvas = {
    openShape: ({ number, points, order }) => shapes.set(number, { points: new Float32Array(points.length), order: new Uint16Array(order.length) }),
    fillShape: (number, from, part) => shapes.get(number)[part instanceof Float32Array ? "points" : "order"].set(part, from),
    dropShape: (number) => assert.ok(shapes.delete(number)),
  };
  const uploads = new Uploads(canvas, (number) => { done.push(number); return useful; });
  const job = (...numbers) => ({ answer: JSON.stringify({ shapes: numbers.map((number) => ({ number, each: 2 })) }), shapes: numbers.map((n) => ({ points: new Float32Array(10).fill(n), order: new Uint16Array(n === 6 ? 0 : 4).fill(n) })) });
  uploads.add(1, job(5, 6));
  uploads.add(2, job(7));
  return { uploads, shapes, done };
}

test("large shapes go to the graphics card a part at a time, and are told when all of a job is there", () => {
  const { uploads, shapes, done } = start();
  assert.equal(uploads.send(24), true); // six numbers
  assert.deepEqual([...shapes.get(5).points], [5, 5, 5, 5, 5, 5, 0, 0, 0, 0]);
  // 48 bytes for the first shape, 40 for the second, and 48 for the third.
  for (let i = 0; i < 2; i++) { assert.deepEqual(done, []); assert.equal(uploads.send(24), true); }
  assert.equal(uploads.send(24), true);
  assert.deepEqual(done, [1]);
  assert.equal(uploads.send(24), true);
  assert.equal(uploads.send(24), false);
  assert.deepEqual(done, [1, 2]);
  for (const n of [5, 6, 7]) assert.ok([...shapes.get(n).points, ...shapes.get(n).order].every((one) => one === n), `shape ${n}`);
});

test("shapes that nobody needs any more go again", () => {
  const { uploads, shapes, done } = start(false);
  assert.equal(uploads.send(1000), false);
  assert.deepEqual([done, shapes.size], [[1, 2], 0]);
});

test("after the canvas forgot all shapes, nothing more is sent", () => {
  const { uploads, shapes, done } = start();
  uploads.send(24);
  shapes.clear();
  uploads.forget();
  assert.deepEqual([done, uploads.send(1000), shapes.size], [[1, 2], false, 0]);
});
