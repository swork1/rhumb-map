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
