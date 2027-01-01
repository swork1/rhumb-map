import assert from "node:assert/strict";
import { test } from "node:test";
import { LngLat } from "./lng_lat.js";
import { LngLatBounds } from "./lng_lat_bounds.js";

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

test("corners can be set, and _sw and _ne give them", () => {
  const bounds = new LngLatBounds();
  assert.equal(bounds.setSouthWest([1, 2]).setNorthEast({ lng: 3, lat: 4 }), bounds);
  assert.deepEqual(bounds.toArray(), [[1, 2], [3, 4]]);
  assert.deepEqual([bounds._sw.lng, bounds._sw.lat, bounds._ne.lng, bounds._ne.lat], [1, 2, 3, 4]);
});

test("intersects sees shared points and the 180th meridian", () => {
  assert.equal(new LngLatBounds([0, 0], [10, 10]).intersects([[10, 10], [20, 20]]), true);
  assert.equal(new LngLatBounds([0, 0], [10, 10]).intersects([0, 11, 10, 20]), false);
  const across = new LngLatBounds([170, -10], [-170, 10]);
  assert.equal(across.intersects([[175, -5], [179, 5]]), true);
  assert.equal(across.intersects([[-179, -5], [-175, 5]]), true);
  assert.equal(across.intersects([[0, -5], [10, 5]]), false);
  assert.equal(across.intersects([[-170, -10], [170, 10]]), true);
  assert.equal(new LngLatBounds([-180, -10], [180, 10]).intersects([[10, -5], [20, 5]]), true);
  assert.equal(new LngLatBounds([370, 0], [380, 10]).intersects([[15, 0], [25, 10]]), true);
  assert.equal(new LngLatBounds([200, -10], [-170, 10]).intersects([[-175, -5], [-172, 5]]), true);
  assert.equal(new LngLatBounds([0, 0], [1, 1]).intersects(new LngLatBounds()), false);
  assert.equal(new LngLatBounds().intersects([[0, 0], [1, 1]]), false);
});

test("adjustAntiMeridian moves the east and fromLngLat wraps the center", () => {
  const across = new LngLatBounds([175.813127, -20.157768], [-178.340903, -15.449124]);
  const adjusted = across.adjustAntiMeridian();
  assert.deepEqual([adjusted.getWest(), adjusted.getEast()], [175.813127, 181.659097]);
  assert.equal(across.getEast(), -178.340903);
  const normal = new LngLatBounds([0, 1], [2, 3]);
  const copy = normal.adjustAntiMeridian();
  assert.notEqual(copy, normal);
  assert.deepEqual(copy.toArray(), normal.toArray());
  assert.equal(new LngLatBounds().adjustAntiMeridian().isEmpty(), true);
  const center = new LngLat(10, 20);
  assert.deepEqual(LngLatBounds.fromLngLat(center, 100).toArray(), center.toBounds(100).toArray());
  assert.deepEqual(LngLatBounds.fromLngLat(center).toArray(), [[10, 20], [10, 20]]);
});
