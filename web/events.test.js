import assert from "node:assert/strict";
import { test } from "node:test";
import { Evented } from "./events.js";

test("listeners come and go, also while they are called", () => {
  const thing = new Evented();
  const heard = [];
  const second = () => heard.push("second");
  thing.once("a", (event) => { heard.push(event.type); thing.off("a", second); thing.fire("a"); });
  thing.on("a", second);
  thing.on("a", ({ target, extra }) => heard.push(target === thing, extra));
  thing.fire("a", { extra: 1 });
  assert.deepEqual(heard, ["a", true, undefined, true, 1]);
});

test("a listener must be a function", () => {
  assert.throws(() => new Evented().on("a", "b"), /must be a function/);
});

test("once without a listener is a promise", async () => {
  const thing = new Evented();
  const soon = thing.once("a");
  thing.fire("a", { extra: 2 });
  assert.equal((await soon).extra, 2);
});
