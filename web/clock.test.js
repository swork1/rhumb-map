import assert from "node:assert/strict";
import { test } from "node:test";
import { isTimeFrozen, now, restoreNow, setNow } from "./clock.js";

test("a page can freeze the clock and let it go", () => {
  assert.equal(isTimeFrozen(), false);
  const before = performance.now();
  assert.ok(now() >= before && now() <= performance.now() + 1);
  setNow(1234);
  assert.equal(isTimeFrozen(), true);
  assert.equal(now(), 1234);
  setNow(99.5);
  assert.equal(now(), 99.5);
  assert.throws(() => setNow(NaN));
  assert.throws(() => setNow("soon"));
  restoreNow();
  assert.equal(isTimeFrozen(), false);
  assert.ok(now() >= performance.now() - 1);
  restoreNow();
  assert.equal(isTimeFrozen(), false);
});
