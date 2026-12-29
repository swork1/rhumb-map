import assert from "node:assert/strict";
import { after, test } from "node:test";
import { openBrowser } from "../tests/browser/open_browser.js";

const browser = await openBrowser();
after(() => browser.close());

const style = {
  version: 8,
  sources: { points: { type: "geojson", data: { type: "FeatureCollection", features: [
    { type: "Feature", properties: { radius: 20 }, geometry: { type: "Point", coordinates: [0, 0] } },
  ] } } },
  layers: [
    { id: "back", type: "background", paint: { "background-color": "#000" } },
    { id: "heat", type: "heatmap", source: "points", paint: {
      "heatmap-radius": ["get", "radius"],
      "heatmap-color": ["interpolate", ["linear"], ["heatmap-density"], 0, "rgba(0,0,0,0)", 1, "#fff"],
    } },
  ],
};

async function draw({ Map }, { lose, style }) {
  const container = document.body.appendChild(document.createElement("div"));
  container.style.cssText = "width: 64px; height: 64px";
  const map = new Map({ container, style, center: [0, 0], zoom: 0, attributionControl: false, preserveDrawingBuffer: true });
  const errors = [];
  map.on("error", ({ error }) => errors.push(error.message));
  await map.once("idle");
  const gl = map.getCanvas().getContext("webgl2");
  const read = (x, y) => {
    const one = new Uint8Array(4);
    gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, one);
    return [...one];
  };
  const center = read(32, 32);
  const corner = read(1, 1);
  const found = map.queryRenderedFeatures([32, 32], { layers: ["heat"] }).map((f) => f.properties.radius);
  container.style.width = "96px";
  map.resize();
  const resized = read(48, 32);
  if (lose) {
    const loss = gl.getExtension("WEBGL_lose_context");
    const back = new Promise((resolve) => map.getCanvas().addEventListener("webglcontextrestored", resolve));
    loss.loseContext();
    await new Promise((resolve) => setTimeout(resolve, 50));
    loss.restoreContext();
    await back;
    await map.once("idle");
  }
  const after = read(48, 32);
  map.remove();
  return { center, corner, found, resized, after, errors };
}

test("a heatmap draws points, takes its color from the density, and can be queried", async () => {
  const seen = await browser.run(draw, { lose: false, style });
  assert.deepEqual(seen.errors, []);
  assert.ok(seen.center[0] > 0, `center ${seen.center}`);
  assert.deepEqual(seen.corner, [0, 0, 0, 255]);
  assert.deepEqual(seen.found, [20]);
  assert.ok(seen.resized[0] > 0, `resized ${seen.resized}`);
});

test("a heatmap comes back after the graphics card is lost", async () => {
  const seen = await browser.run(draw, { lose: true, style });
  assert.deepEqual(seen.errors, []);
  assert.deepEqual(seen.after, seen.resized);
});
