import assert from "node:assert/strict";
import { test } from "node:test";
import { LngLat } from "./lng_lat.js";

test("a distance is along the ground", () => {
  const near = (a, b) => assert.ok(Math.abs(a / b - 1) < 0.001, `${a} is not ${b}`);
  near(new LngLat(0, 0).distanceTo(new LngLat(0, 90)), 10_007_557);
  near(new LngLat(170, 60).distanceTo(new LngLat(190, 60)), 1_107_709);
  assert.equal(new LngLat(3, 4).distanceTo(new LngLat(3, 4)), 0);
});

test("wrap brings a longitude into -180 to 180, with 180 for -180", () => {
  const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);
  const place = new LngLat(286.0251, 40.7736);
  near(place.wrap().lng, -73.9749);
  assert.equal(place.wrap().lat, 40.7736);
  assert.equal(place.lng, 286.0251);
  assert.equal(new LngLat(-190, 0).wrap().lng, 170);
  assert.equal(new LngLat(-180, 0).wrap().lng, 180);
  assert.equal(new LngLat(180, 0).wrap().lng, 180);
  assert.equal(new LngLat(540, 0).wrap().lng, 180);
  assert.equal(new LngLat(0, 0).wrap().lng, 0);
});
