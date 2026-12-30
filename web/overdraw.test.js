import assert from "node:assert/strict";
import { after, test } from "node:test";
import { openBrowser } from "../tests/browser/open_browser.js";

const browser = await openBrowser({});
after(() => browser.close());

test("the overdraw inspector colors each pixel by how often it was drawn", async () => {
  const got = await browser.run(async ({ Map }) => {
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 64px; height: 64px";
    const square = { type: "Polygon", coordinates: [[[-10, -10], [-10, 10], [10, 10], [10, -10], [-10, -10]]] };
    const style = { version: 8, zoom: 0, sources: { s: { type: "geojson", data: square } }, layers: [
      { id: "bg", type: "background", paint: { "background-color": "white" } },
      { id: "a", type: "fill", source: "s", paint: { "fill-color": "green" } }] };
    const map = new Map({ container, style, preserveDrawingBuffer: true });
    const gl = map.getCanvas().getContext("webgl2");
    const pixel = (x, y) => { const p = new Uint8Array(4); gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, p); return [...p]; };
    await map.once("idle");
    const plain = [pixel(32, 32), pixel(2, 2)];
    map.showOverdrawInspector = true;
    const said = map.showOverdrawInspector;
    await map.once("idle");
    const shown = [pixel(32, 32), pixel(2, 2)];
    map.showOverdrawInspector = false;
    await map.once("idle");
    const after = [map.showOverdrawInspector, pixel(32, 32), pixel(2, 2)];
    map.remove();
    return { plain, said, shown, after };
  });
  assert.deepEqual(got.plain, [[0, 128, 0, 255], [255, 255, 255, 255]]);
  assert.equal(got.said, true);
  assert.deepEqual(got.shown, [[64, 64, 64, 255], [32, 32, 32, 255]]);
  assert.deepEqual(got.after, [false, [0, 128, 0, 255], [255, 255, 255, 255]]);
});
