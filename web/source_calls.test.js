import assert from "node:assert/strict";
import { after, test } from "node:test";
import { openBrowser } from "../tests/browser/open_browser.js";

// 1x1 half-transparent red and 1x1 solid blue PNGs.
const RED = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
const BLUE = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPj/HwADBwIAMCbHYQAAAABJRU5ErkJggg==", "base64");
const LAND = Buffer.from([
  0x1a, 0x21, 0x78, 0x02, 0x0a, 0x04, 0x6c, 0x61, 0x6e, 0x64, 0x28, 0x80, 0x20, 0x12, 0x14,
  0x08, 0x07, 0x18, 0x03, 0x22, 0x0e,
  0x09, 0x00, 0x00, 0x1a, 0xfe, 0x3f, 0x00, 0x00, 0xfe, 0x3f, 0xfd, 0x3f, 0x00, 0x0f,
]);
const ROAD = Buffer.from(LAND);
ROAD.set(Buffer.from("road"), 6);

const browser = await openBrowser({ files: {
  "/red/0/0/0.png": RED, "/blue/0/0/0.png": BLUE, "/maps/0/0/0.png": RED,
  "/maps/red.json": JSON.stringify({ tiles: ["{z}/{x}/{y}.png"], maxzoom: 0 }),
  "/maps/blue.json": JSON.stringify({ tiles: ["{z}/{x}/{y}.png"], maxzoom: 0 }),
  "/land/0/0/0.mvt": LAND, "/road/0/0/0.mvt": ROAD, "/tj/0/0/0.mvt": LAND,
  "/tj/road.json": JSON.stringify({ tiles: ["{z}/{x}/{y}.mvt"], minzoom: 0, maxzoom: 0 }),
} });
after(() => browser.close());

test("tile sources change their tiles and URL, and GeoJSON returns its data", async () => {
  const seen = await browser.run(async ({ Map }) => {
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 64px; height: 64px";
    const errors = [];
    const map = new Map({
      container, interactive: false, attributionControl: false, preserveDrawingBuffer: true, fadeDuration: 0,
      center: [0, 0], zoom: 0,
      style: { version: 8, sources: {
        r: { type: "raster", tiles: ["/red/{z}/{x}/{y}.png"], maxzoom: 0 },
        v: { type: "vector", tiles: ["/land/{z}/{x}/{y}.mvt"], minzoom: 0, maxzoom: 0 },
        g: { type: "geojson", data: { type: "Feature", properties: { n: 1 }, geometry: { type: "Point", coordinates: [0, 0] } } },
      }, layers: [
        { id: "land", type: "fill", source: "v", "source-layer": "land" },
        { id: "road", type: "fill", source: "v", "source-layer": "road" },
        { id: "sat", type: "raster", source: "r", paint: { "raster-fade-duration": 0 } },
      ] },
    });
    map.on("error", ({ error }) => errors.push(error.message));
    const read = () => {
      const gl = map.getCanvas().getContext("webgl2");
      const px = new Uint8Array(4);
      gl.readPixels(32, 32, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      return [...px];
    };
    await map.once("idle");
    const raster = map.getSource("r");
    const vector = map.getSource("v");
    const geo = map.getSource("g");
    const before = { pixel: read(), land: map.queryRenderedFeatures({ layers: ["land"] }).length, road: map.queryRenderedFeatures({ layers: ["road"] }).length };
    const geoBefore = await geo.getData();
    geo.setData({ type: "Feature", properties: { n: 2 }, geometry: { type: "Point", coordinates: [1, 1] } });
    const geoAfter = await geo.getData();
    const geoFresh = await map.getSource("g").getData();

    const same = raster.setTiles(["/blue/{z}/{x}/{y}.png"]) === raster && vector.setTiles(["/road/{z}/{x}/{y}.mvt"]) === vector;
    const fields = { raster: raster.serialize(), vector: vector.serialize(), visible: raster.tiles, hasUrl: "url" in raster };
    await map.once("idle");
    const tiles = { pixel: read(), land: map.queryRenderedFeatures({ layers: ["land"] }).length, road: map.queryRenderedFeatures({ layers: ["road"] }).length };

    raster.setUrl("/maps/red.json");
    vector.setUrl("/tj/road.json");
    const urls = { raster: raster.serialize(), vector: vector.serialize(), visible: raster.url, hasTiles: "tiles" in raster, exposed: [typeof geo.setTiles, typeof geo.setUrl] };
    await map.once("idle");
    const moved = { pixel: read(), land: map.queryRenderedFeatures({ layers: ["land"] }).length, road: map.queryRenderedFeatures({ layers: ["road"] }).length };

    const bad = [() => raster.setTiles("x"), () => raster.setTiles([]), () => raster.setUrl(4), () => vector.setTiles([3])];
    for (const call of bad) call();
    const kept = raster.serialize();
    map.remove();
    return { errors, before, tiles, moved, fields, urls, kept, same, geoBefore, geoAfter, geoFresh };
  });
  assert.deepEqual(seen.errors, [
    "setTiles: sources.r.tiles must be a list",
    "setTiles: sources.r must have url or tiles",
    "setUrl: sources.r.url must be text",
    "setTiles: sources.v.tiles must be text",
  ]);
  assert.equal(seen.same, true);
  assert.deepEqual(seen.before, { pixel: [127, 0, 0, 255], land: 1, road: 0 });
  assert.equal(seen.geoBefore.properties.n, 1);
  assert.equal(seen.geoAfter.properties.n, 2);
  assert.deepEqual(seen.geoFresh, seen.geoAfter);
  assert.equal(seen.fields.visible[0], "/blue/{z}/{x}/{y}.png");
  assert.equal(seen.fields.hasUrl, false);
  assert.deepEqual(seen.fields.raster.tiles, ["/blue/{z}/{x}/{y}.png"]);
  assert.deepEqual(seen.fields.vector.tiles, ["/road/{z}/{x}/{y}.mvt"]);
  assert.ok(seen.tiles.pixel[2] > 240 && seen.tiles.pixel[0] < 15);
  assert.deepEqual([seen.tiles.land, seen.tiles.road], [0, 1]);
  assert.equal(seen.urls.visible, "/maps/red.json");
  assert.equal(seen.urls.hasTiles, false);
  assert.equal(seen.urls.raster.tiles, undefined);
  assert.equal(seen.urls.vector.url, "/tj/road.json");
  assert.deepEqual(seen.urls.exposed, ["undefined", "undefined"]);
  assert.ok(seen.moved.pixel[0] > 120 && seen.moved.pixel[2] === 0 && seen.moved.land === 1 && seen.moved.road === 0, JSON.stringify(seen.moved));
  assert.equal(seen.kept.url, "/maps/red.json");
  assert.equal(seen.kept.tiles, undefined);
});
