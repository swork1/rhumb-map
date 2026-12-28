import assert from "node:assert/strict";
import { after, test } from "node:test";
import { openBrowser } from "../tests/browser/open_browser.js";

const browser = await openBrowser();
after(() => browser.close());

test("a page can ask how high the ground is", async () => {
  const seen = await browser.run(async ({ Map }) => {
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 64px; height: 64px";
    // 1000.5 meters in the encoding of Mapbox, everywhere.
    const picture = document.createElement("canvas");
    picture.width = picture.height = 4;
    const drawing = picture.getContext("2d");
    drawing.fillStyle = `rgb(1, ${134 + 39}, ${160 + 21})`;
    drawing.fillRect(0, 0, 4, 4);
    const map = new Map({ container, attributionControl: false, zoom: 1, style: { version: 8, layers: [],
      sources: { heights: { type: "raster-dem", tiles: [picture.toDataURL()], maxzoom: 0 } } } });
    await map.once("load");
    const flat = [map.getTerrain(), map.queryTerrainElevation([10, 20])];
    map.setTerrain({ source: "heights", exaggeration: 2 });
    await map.once("idle");
    const high = [map.getTerrain(), map.queryTerrainElevation([10, 20]), map.queryTerrainElevation([10, 20], { exaggerated: false })];
    const errors = [];
    map.on("error", ({ error }) => errors.push(error.message));
    map.removeSource("heights");
    map.setTerrain();
    map.removeSource("heights");
    const end = map.queryTerrainElevation([10, 20]);
    map.remove();
    return { flat, high, end, errors };
  });
  assert.deepEqual(seen.flat, [null, null]);
  assert.deepEqual(seen.high[0], { source: "heights", exaggeration: 2 });
  assert.ok(Math.abs(seen.high[1] - 2001) < 0.01 && Math.abs(seen.high[2] - 1000.5) < 0.01, `${seen.high}`);
  assert.equal(seen.end, null);
  assert.deepEqual(seen.errors, ['removeSource: source "heights" is used by the terrain']);
});

test("the map lies on the hills", async () => {
  const seen = await browser.run(async ({ Map }) => {
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 64px; height: 64px";
    // The north is about 3000 meters high, and the south is at the sea.
    const picture = document.createElement("canvas");
    picture.width = picture.height = 64;
    const drawing = picture.getContext("2d");
    for (const [color, from] of [["rgb(2, 0, 0)", 0], ["rgb(1, 134, 160)", 32]]) {
      drawing.fillStyle = color;
      drawing.fillRect(0, from, 64, 32);
    }
    const map = new Map({ container, attributionControl: false, interactive: false, preserveDrawingBuffer: true, zoom: 5, center: [0, -4], maxPitch: 85, pitch: 80,
      style: { version: 8, layers: [{ id: "b", type: "background", paint: { "background-color": "#00f" } }],
        sources: { heights: { type: "raster-dem", tiles: [picture.toDataURL()], maxzoom: 0 } } } });
    const at = (y) => {
      const gl = map.getCanvas().getContext("webgl2");
      const color = new Uint8Array(4);
      gl.readPixels(32, 63 - y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, color);
      return [...color];
    };
    const errors = [];
    map.on("error", ({ error }) => errors.push(error.message));
    await map.once("load");
    map.setTerrain({ source: "heights", exaggeration: 0 });
    await map.once("idle");
    const flat = [at(2), at(40)];
    map.setTerrain({ source: "heights", exaggeration: 100 });
    await map.once("idle");
    const hilly = [at(2), at(40)];
    map.setTerrain();
    await map.once("idle");
    map.remove();
    return { flat, hilly, errors };
  });
  assert.deepEqual(seen.errors, []);
  assert.deepEqual(seen.flat, [[0, 0, 0, 0], [0, 0, 255, 255]]);
  assert.deepEqual(seen.hilly, [[0, 0, 255, 255], [0, 0, 255, 255]]);
});
