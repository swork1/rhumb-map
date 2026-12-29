import assert from "node:assert/strict";
import { after, test } from "node:test";
import { openBrowser } from "../tests/browser/open_browser.js";

// 1x1 half-transparent red and 1x1 solid blue PNGs.
const RED = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
const BLUE = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPj/HwADBwIAMCbHYQAAAABJRU5ErkJggg==", "base64");

const browser = await openBrowser({ files: {
  "/tiles/0/0/0.png": RED,
  "/tms/1/0/1.png": BLUE,
  "/maps/sat.json": JSON.stringify({ tiles: ["{z}/{x}/{y}.png"], maxzoom: 0, attribution: "Sat" }),
  "/maps/0/0/0.png": BLUE,
  "/bad.json": "{not json",
  "/corrupt/0/0/0.png": "not a png",
} });
after(() => browser.close());

test("draws inline raster tiles, TileJSON with relative URLs, TMS, and paint changes", async () => {
  const seen = await browser.run(async ({ Map }) => {
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 64px; height: 64px";
    const readCenter = (map) => {
      const gl = map.getCanvas().getContext("webgl2");
      const px = new Uint8Array(4);
      gl.readPixels(32, 32, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      return [...px];
    };
    const errors = [];
    const map = new Map({
      container, interactive: false, attributionControl: false, preserveDrawingBuffer: true, fadeDuration: 0,
      center: [0, 0], zoom: 0,
      style: { version: 8, transition: { duration: 0 }, sources: { r: { type: "raster", tiles: ["/tiles/{z}/{x}/{y}.png"], maxzoom: 0 } },
        layers: [{ id: "sat", type: "raster", source: "r", paint: { "raster-fade-duration": 0 } }] },
    });
    map.on("error", ({ error }) => errors.push(error.message));
    await map.once("load");
    const red = readCenter(map);

    map.setPaintProperty("sat", "raster-opacity", 0.5);
    await map.once("render");
    const half = readCenter(map);

    // Replace style with TileJSON pointing to relative blue tile.
    map.setStyle({ version: 8, sources: { tj: { type: "raster", url: "/maps/sat.json" } },
      layers: [{ id: "sat", type: "raster", source: "tj", paint: { "raster-fade-duration": 0 } }] });
    await map.once("idle");
    const blue = readCenter(map);
    const credits = map.getCredits();

    // Add and remove raster source at runtime; TMS row flips y=0 to y=1 at z=1.
    map.addSource("tms", { type: "raster", tiles: ["/tms/{z}/{x}/{y}.png"], scheme: "tms", minzoom: 1, maxzoom: 1, tileSize: 256 });
    map.addLayer({ id: "tms", type: "raster", source: "tms", paint: { "raster-fade-duration": 0 } });
    map.removeLayer("tms");
    map.removeSource("tms");
    map.remove();
    return { red, half, blue, credits, errors };
  });
  assert.deepEqual(seen.errors, []);
  assert.ok(seen.red[0] > 120 && seen.red[0] < 135 && seen.red[2] === 0 && seen.red[3] > 120 && seen.red[3] < 135);
  assert.ok(seen.half[0] > 58 && seen.half[0] < 70 && seen.half[2] === 0 && seen.half[3] > 58 && seen.half[3] < 70);
  assert.ok(seen.blue[2] > 240 && seen.blue[0] < 15 && seen.blue[3] > 240);
  assert.deepEqual(seen.credits, ["Sat"]);
});

test("bad TileJSON and corrupt images emit errors, a missing tile does not, and all reach idle", async () => {
  const errors = await browser.run(async ({ Map }) => {
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 64px; height: 64px";
    const found = [];
    for (const source of [
      { type: "raster", url: "/bad.json" },
      { type: "raster", tiles: ["/missing/{z}/{x}/{y}.png"], maxzoom: 0 },
      { type: "raster", tiles: ["/corrupt/{z}/{x}/{y}.png"], maxzoom: 0 },
    ]) {
      const map = new Map({
        container, interactive: false, attributionControl: false, preserveDrawingBuffer: true, fadeDuration: 0,
        center: [0, 0], zoom: 0,
        style: { version: 8, sources: { r: source }, layers: [{ id: "sat", type: "raster", source: "r", paint: { "raster-fade-duration": 0 } }] },
      });
      map.on("error", ({ error }) => found.push(error.message));
      await map.once("idle");
      map.remove();
    }
    return found;
  });
  assert.equal(errors.length, 2);
  assert.match(errors[0], /\/bad\.json:/);
  assert.match(errors[1], /^tile 0\/0\/0:/);
});
