import assert from "node:assert/strict";
import { after, test } from "node:test";
import { openBrowser } from "../tests/browser/open_browser.js";

const browser = await openBrowser({});
after(() => browser.close());

test("pausing a source keeps its tiles while zooming, and resuming loads new ones", async () => {
  const got = await browser.run(async ({ Map }) => {
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 64px; height: 64px";
    const square = { type: "Polygon", coordinates: [[[-10, -10], [-10, 10], [10, 10], [10, -10], [-10, -10]]] };
    const style = { version: 8, zoom: 0, sources: { s: { type: "geojson", data: square } }, layers: [
      { id: "a", type: "fill", source: "s", paint: { "fill-color": "green", "fill-opacity": ["interpolate", ["linear"], ["zoom"], 0.5, 0, 1, 1] } }] };
    const map = new Map({ container, style, preserveDrawingBuffer: true });
    const gl = map.getCanvas().getContext("webgl2");
    const pixel = () => { const p = new Uint8Array(4); gl.readPixels(32, 32, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, p); return [...p]; };
    await map.once("load");
    const before = pixel();
    map._pauseTiles("s", true);
    map.setZoom(2);
    await map.once("idle");
    const paused = pixel();
    map._pauseTiles("s", false);
    map.triggerRepaint();
    await map.once("idle");
    const resumed = pixel();
    map.remove();
    return { before, paused, resumed };
  });
  assert.deepEqual(got.before, [0, 0, 0, 0]);
  assert.deepEqual(got.paused, [0, 128, 0, 255]);
  assert.deepEqual(got.resumed, [0, 128, 0, 255]);
});
