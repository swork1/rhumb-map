import assert from "node:assert/strict";
import { after, test } from "node:test";
import { openBrowser } from "../tests/browser/open_browser.js";

const browser = await openBrowser({});
after(() => browser.close());

test("background, fill and line patterns react to missing, added, updated and removed images and setPaintProperty", async () => {
  const seen = await browser.run(async ({ Map }) => {
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 100px; height: 100px";
    const solid = (rgba, size = 4) => {
      const data = new Uint8ClampedArray(4 * size * size);
      for (let i = 0; i < data.length; i += 4) data.set(rgba, i);
      return new ImageData(data, size, size);
    };
    const style = {
      version: 8,
      sources: {
        box: { type: "geojson", data: { type: "FeatureCollection", features: [
          { type: "Feature", properties: { pat: "green" }, geometry: { type: "Polygon", coordinates: [[[-10, -10], [10, -10], [10, 10], [-10, 10], [-10, -10]]] } },
        ] } },
        road: { type: "geojson", data: { type: "LineString", coordinates: [[-30, 0], [30, 0]] } },
      },
      layers: [
        { id: "bg", type: "background", paint: { "background-pattern": "blue" } },
        { id: "area", type: "fill", source: "box", paint: { "fill-pattern": ["get", "pat"], "fill-outline-color": "yellow" } },
        { id: "line", type: "line", source: "road", paint: { "line-width": 10, "line-pattern": "red" } },
      ],
    };
    const map = new Map({ container, pixelRatio: 1, preserveDrawingBuffer: true, zoom: 1, style });
    const missing = [];
    map.on("styleimagemissing", ({ id }) => missing.push(id));
    const read = async () => {
      await map.once("idle");
      const gl = map.getCanvas().getContext("webgl2");
      return [[10, 10], [50, 70], [50, 50], [50, 30]].map(([x, y]) => {
        const p = new Uint8Array(4);
        gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, p);
        return p.join();
      });
    };
    const before = await read();
    map.addImage("blue", solid([0, 0, 255, 255])).addImage("green", solid([0, 255, 0, 255])).addImage("red", solid([255, 0, 0, 255]));
    const loaded = await read();
    map.updateImage("red", solid([255, 255, 0, 255]));
    const updated = await read();
    map.setPaintProperty("line", "line-offset", 20);
    const offset = await read();
    const hitOld = map.queryRenderedFeatures([50, 50], { layers: ["line"] }).length;
    const hitNew = map.queryRenderedFeatures([50, 70], { layers: ["line"] }).length;
    map.removeImage("green");
    const removed = await read();
    map.remove();
    return { missing: missing.sort(), before, loaded, updated, offset, removed, hitOld, hitNew };
  });
  assert.deepEqual(seen.missing, ["blue", "green", "red"]);
  assert.deepEqual(seen.before, ["0,0,0,0", "0,0,0,0", "0,0,0,0", "0,0,0,0"]);
  assert.deepEqual(seen.loaded, ["0,0,255,255", "0,255,0,255", "255,0,0,255", "0,255,0,255"]);
  assert.deepEqual(seen.updated, ["0,0,255,255", "0,255,0,255", "255,255,0,255", "0,255,0,255"]);
  assert.deepEqual(seen.offset, ["0,0,255,255", "0,255,0,255", "0,255,0,255", "255,255,0,255"]);
  assert.equal(seen.hitOld, 0);
  assert.equal(seen.hitNew, 1);
  assert.deepEqual(seen.removed, ["0,0,255,255", "0,0,255,255", "0,0,255,255", "255,255,0,255"]);
});
