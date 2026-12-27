import assert from "node:assert/strict";
import { test } from "node:test";
import { LngLat } from "./lng_lat.js";

test("a distance is along the ground", () => {
  const near = (a, b) => assert.ok(Math.abs(a / b - 1) < 0.001, `${a} is not ${b}`);
  near(new LngLat(0, 0).distanceTo(new LngLat(0, 90)), 10_007_557);
  near(new LngLat(170, 60).distanceTo(new LngLat(190, 60)), 1_107_709);
  assert.equal(new LngLat(3, 4).distanceTo(new LngLat(3, 4)), 0);
});
