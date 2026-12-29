import assert from "node:assert/strict";
import { after, test } from "node:test";
import { openBrowser } from "../tests/browser/open_browser.js";

const browser = await openBrowser({});
after(() => browser.close());

const tile = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAYAAACp8Z5+AAAAOElEQVR4nE3KQRVAAABAsYUQQgghhBBCCCGEEEIIITT4uLnuDZpopYMMNNNG5wcjLbTT9cG/3y8840oXcRFBtTQAAAAASUVORK5CYII=";

/** Runs in the page: draws a hillshade on white, and tells the colors at some points after each change. */
async function draw({ Map }, { paint, changes = [], tile }) {
  const container = document.body.appendChild(document.createElement("div"));
  container.style.cssText = "width: 256px; height: 256px";
  const source = { type: "raster-dem", tiles: [tile], tileSize: 512, encoding: "custom", redFactor: 1000, greenFactor: 0, blueFactor: 0, baseShift: 0 };
  const layers = [
    { id: "back", type: "background", paint: { "background-color": "white" } },
    { id: "hills", type: "hillshade", source: "dem", paint },
  ];
  const map = new Map({ container, style: { version: 8, sources: { dem: source }, layers }, center: [0, 0], zoom: 0, preserveDrawingBuffer: true });
  const errors = [];
  map.on("error", ({ error }) => errors.push(error.message));
  await map.once("idle");
  const gl = map.getCanvas().getContext("webgl2");
  const points = [[128, 128], [64, 64], [192, 192]];
  const look = () => points.map(([x, y]) => { const pixel = new Uint8Array(4); gl.readPixels(x, 255 - y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel); return [...pixel.subarray(0, 3)]; });
  const seen = [look()];
  for (const [name, ...given] of changes) { map.setPaintProperty("hills", name, ...given); await map.once("idle"); seen.push(look()); }
  map.remove();
  return { seen, errors };
}

test("a hillshade draws from a source of heights, and its paint changes it", async () => {
  const { seen: [usual, steep, red], errors } = await browser.run(draw, {
    tile,
    paint: { "hillshade-exaggeration": 0.5 },
    changes: [["hillshade-exaggeration", 1], ["hillshade-shadow-color", "red"]],
  });
  assert.deepEqual(errors, []);
  assert.ok(usual.some(([r, g, b]) => r < 250 || g < 250 || b < 250), `${usual}`);
  assert.notDeepEqual(steep, usual);
  assert.ok(red.some(([r, g]) => r > g + 10), `${red}`);
});

test("a hillshade on the terrain's source is seen on the hills", async () => {
  const seen = await browser.run(async ({ Map }) => {
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 128px; height: 128px";
    const picture = document.createElement("canvas");
    picture.width = picture.height = 64;
    const drawing = picture.getContext("2d");
    const gradient = drawing.createLinearGradient(0, 0, 64, 0);
    gradient.addColorStop(0, "rgb(0, 0, 0)");
    gradient.addColorStop(1, "rgb(255, 0, 0)");
    drawing.fillStyle = gradient;
    drawing.fillRect(0, 0, 64, 64);
    const source = { type: "raster-dem", tiles: [picture.toDataURL()], maxzoom: 0, encoding: "custom", redFactor: 1000, greenFactor: 0, blueFactor: 0, baseShift: 0 };
    const map = new Map({ container, attributionControl: false, interactive: false, preserveDrawingBuffer: true, fadeDuration: 0, zoom: 2, center: [0, 0], pitch: 60,
      style: { version: 8, sources: { dem: source }, layers: [
        { id: "back", type: "background", paint: { "background-color": "white" } },
        { id: "hills", type: "hillshade", source: "dem", paint: { "hillshade-exaggeration": 1, "hillshade-shadow-color": "#000", "hillshade-highlight-color": "#fff" } },
      ] } });
    const errors = [];
    map.on("error", ({ error }) => errors.push(error.message));
    await map.once("load");
    map.setTerrain({ source: "dem", exaggeration: 1 });
    await map.once("idle");
    const gl = map.getCanvas().getContext("webgl2");
    const all = new Uint8Array(128 * 128 * 4);
    gl.readPixels(0, 0, 128, 128, gl.RGBA, gl.UNSIGNED_BYTE, all);
    let dark = 0, light = 0;
    for (let i = 0; i < 128 * 128; i++) {
      const r = all[4 * i];
      if (r < 128) dark++;
      else if (r < 245) light++;
    }
    const terrain = map.getTerrain();
    map.remove();
    return { dark, light, terrain, errors };
  });
  assert.deepEqual(seen.errors, []);
  assert.deepEqual(seen.terrain, { source: "dem", exaggeration: 1 });
  assert.ok(seen.dark + seen.light > 100, `dark ${seen.dark}, light ${seen.light}`);
});

test("the light of a hillshade on 3D ground turns with the map", async () => {
  const seen = await browser.run(async ({ Map }) => {
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 128px; height: 128px";
    const picture = document.createElement("canvas");
    picture.width = picture.height = 64;
    const drawing = picture.getContext("2d");
    const gradient = drawing.createLinearGradient(0, 0, 64, 0);
    gradient.addColorStop(0, "rgb(0, 0, 0)");
    gradient.addColorStop(1, "rgb(255, 0, 0)");
    drawing.fillStyle = gradient;
    drawing.fillRect(0, 0, 64, 64);
    const source = { type: "raster-dem", tiles: [picture.toDataURL()], maxzoom: 0, encoding: "custom", redFactor: 1000, greenFactor: 0, blueFactor: 0, baseShift: 0 };
    const map = new Map({ container, attributionControl: false, interactive: false, preserveDrawingBuffer: true, fadeDuration: 0, zoom: 2, center: [10, 10], pitch: 60,
      style: { version: 8, sources: { dem: source }, layers: [
        { id: "back", type: "background", paint: { "background-color": "white" } },
        { id: "hills", type: "hillshade", source: "dem", paint: { "hillshade-exaggeration": 1, "hillshade-shadow-color": "#000", "hillshade-highlight-color": "#fff" } },
      ] } });
    const errors = [];
    map.on("error", ({ error }) => errors.push(error.message));
    await map.once("load");
    map.setTerrain({ source: "dem", exaggeration: 1 });
    await map.once("idle");
    const gl = map.getCanvas().getContext("webgl2");
    const middle = () => { const pixel = new Uint8Array(4); gl.readPixels(64, 64, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel); return pixel[0]; };
    const north = middle();
    map.setBearing(180);
    await map.once("idle");
    const south = middle();
    map.setBearing(0);
    await map.once("idle");
    const back = middle();
    map.remove();
    return { north, south, back, errors };
  });
  assert.deepEqual(seen.errors, []);
  assert.ok(Math.abs(seen.north - seen.south) > 20, `bearing 0 ${seen.north}, bearing 180 ${seen.south}`);
  assert.ok(Math.abs(seen.north - seen.back) <= 2, `back ${seen.back}, first ${seen.north}`);
});
