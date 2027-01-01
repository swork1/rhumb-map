import assert from "node:assert/strict";
import { after, test } from "node:test";
import { openBrowser } from "../tests/browser/open_browser.js";

const RED = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
const BLUE = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPj/HwADBwIAMCbHYQAAAABJRU5ErkJggg==", "base64");
const LAND = Buffer.from([
  0x1a, 0x21, 0x78, 0x02, 0x0a, 0x04, 0x6c, 0x61, 0x6e, 0x64, 0x28, 0x80, 0x20, 0x12, 0x14,
  0x08, 0x07, 0x18, 0x03, 0x22, 0x0e,
  0x09, 0x00, 0x00, 0x1a, 0xfe, 0x3f, 0x00, 0x00, 0xfe, 0x3f, 0xfd, 0x3f, 0x00, 0x0f,
]);
const ROAD = Buffer.from(LAND);
ROAD.set(Buffer.from("road"), 6);

const browser = await openBrowser({ files: { "/red.png": RED, "/blue.png": BLUE, "/land.mvt": LAND, "/road.mvt": ROAD } });
after(() => browser.close());

test("refreshTiles downloads the chosen tiles again and keeps the style", async () => {
  const seen = await browser.run(async ({ Map, addProtocol, removeProtocol }) => {
    const counts = { raster: 0, vector: 0 };
    addProtocol("refresh", async (request) => {
      if (request.url.startsWith("refresh://raster/")) {
        counts.raster += 1;
        return { data: await (await fetch(counts.raster === 1 ? "/red.png" : "/blue.png")).arrayBuffer(), cacheControl: "max-age=60" };
      }
      if (request.url.startsWith("refresh://vec/")) {
        counts.vector += 1;
        return { data: await (await fetch(counts.vector === 1 ? "/land.mvt" : "/road.mvt")).arrayBuffer() };
      }
      throw new Error(`nothing at ${request.url}`);
    });
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 64px; height: 64px";
    const errors = [];
    const events = { styledata: 0, sourcedata: 0 };
    const map = new Map({
      container, interactive: false, attributionControl: false, preserveDrawingBuffer: true, fadeDuration: 0,
      center: [0, 0], zoom: 0,
      style: { version: 8, sources: {
        r: { type: "raster", tiles: ["refresh://raster/{z}/{x}/{y}.png"], maxzoom: 0 },
        v: { type: "vector", tiles: ["refresh://vec/{z}/{x}/{y}.mvt"], minzoom: 0, maxzoom: 0 },
      }, layers: [
        { id: "land", type: "fill", source: "v", "source-layer": "land" },
        { id: "road", type: "fill", source: "v", "source-layer": "road" },
        { id: "sat", type: "raster", source: "r", paint: { "raster-fade-duration": 0 } },
      ] },
    });
    map.on("error", ({ error }) => errors.push(error.message));
    map.on("styledata", () => events.styledata += 1);
    map.on("sourcedata", () => events.sourcedata += 1);
    const read = () => {
      const gl = map.getCanvas().getContext("webgl2");
      const px = new Uint8Array(4);
      gl.readPixels(32, 32, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      return [...px];
    };
    await map.once("idle");
    const before = { pixel: read(), land: map.queryRenderedFeatures({ layers: ["land"] }).length, road: map.queryRenderedFeatures({ layers: ["road"] }).length };
    const told = { ...events };
    const chained = map.refreshTiles("r", [{ z: 0, x: 0, y: 0 }]) === map && map.refreshTiles("v") === map;
    await map.once("idle");
    const after = { pixel: read(), land: map.queryRenderedFeatures({ layers: ["land"] }).length, road: map.queryRenderedFeatures({ layers: ["road"] }).length };
    const midCounts = { ...counts }, midEvents = { ...events };
    map.refreshTiles("v", [{ z: 0, x: 0, y: 0 }]);
    await map.once("idle");
    const more = { ...counts };
    map.refreshTiles("missing");
    map.refreshTiles("v", [{ z: 0, x: 1, y: 0 }]);
    map.refreshTiles("r", "x");
    const finalCounts = { ...counts };
    map.remove();
    removeProtocol("refresh");
    return { errors, before, after, told, midEvents, counts: midCounts, more, finalCounts, chained };
  });
  assert.equal(seen.chained, true);
  assert.equal(seen.before.land, 1);
  assert.equal(seen.before.road, 0);
  assert.ok(seen.before.pixel[0] > seen.before.pixel[2]);
  assert.ok(seen.after.pixel[2] > seen.after.pixel[0]);
  assert.equal(seen.after.land, 0);
  assert.equal(seen.after.road, 1);
  assert.deepEqual(seen.counts, { raster: 2, vector: 2 });
  assert.equal(seen.told.styledata, seen.midEvents.styledata);
  assert.ok(seen.midEvents.sourcedata > seen.told.sourcedata);
  assert.deepEqual(seen.more, { raster: 2, vector: 3 });
  assert.deepEqual(seen.finalCounts, { raster: 2, vector: 3 });
  assert.deepEqual(seen.errors, [
    'refreshTiles: source "missing" is not in the style',
    "refreshTiles: tileIds has a tile that is not in the world",
    "refreshTiles: tileIds must be a list of { x, y, z }",
  ]);
});
