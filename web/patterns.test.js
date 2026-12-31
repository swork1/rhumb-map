import assert from "node:assert/strict";
import { after, test } from "node:test";
import { openBrowser } from "../tests/browser/open_browser.js";

const browser = await openBrowser({});
after(() => browser.close());

test("areas with a pattern have soft edges unless antialias is off", async () => {
  const seen = await browser.run(async ({ Map }) => {
    const solid = (rgba, size = 4) => {
      const data = new Uint8ClampedArray(4 * size * size);
      for (let i = 0; i < data.length; i += 4) data.set(rgba, i);
      return new ImageData(data, size, size);
    };
    const pixelsOf = async (antialias) => {
      const container = document.body.appendChild(document.createElement("div"));
      container.style.cssText = "width: 100px; height: 100px";
      const style = {
        version: 8,
        sources: { box: { type: "geojson", data: { type: "Feature", properties: {}, geometry: { type: "Polygon",
          coordinates: [[[-15, -15], [15, -15], [15, 15], [-5, 15], [-15, 5], [-15, -15]]] } } } },
        layers: [
          { id: "back", type: "background", paint: { "background-color": "white" } },
          { id: "area", type: "fill", source: "box", paint: { "fill-pattern": "ink", "fill-antialias": antialias } },
        ],
      };
      const map = new Map({ container, pixelRatio: 1, preserveDrawingBuffer: true, zoom: 1, center: [0, 0], style });
      await map.once("idle");
      map.addImage("ink", solid([0, 0, 0, 255]));
      await map.once("idle");
      const gl = map.getCanvas().getContext("webgl2");
      const pixels = new Uint8Array(4 * 100 * 100);
      gl.readPixels(0, 0, 100, 100, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      let soft = 0, dark = 0;
      for (let i = 0; i < pixels.length; i += 4) {
        if (pixels[i] > 0 && pixels[i] < 255) soft++;
        if (pixels[i] === 0) dark++;
      }
      map.remove();
      return { soft, dark };
    };
    return { antialiased: await pixelsOf(true), hard: await pixelsOf(false) };
  });
  assert.ok(seen.antialiased.dark > 100 && seen.hard.dark > 100);
  assert.ok(seen.antialiased.soft > 10, `${seen.antialiased.soft} soft pixels`);
  assert.equal(seen.hard.soft, 0);
});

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
