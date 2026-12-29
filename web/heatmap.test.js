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

test("a heatmap lies on the hills, whole", async () => {
  const seen = await browser.run(async ({ Map }) => {
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 64px; height: 64px";
    const picture = document.createElement("canvas");
    picture.width = picture.height = 64;
    const drawing = picture.getContext("2d");
    for (const [color, from] of [["rgb(2, 0, 0)", 0], ["rgb(1, 134, 160)", 32]]) {
      drawing.fillStyle = color;
      drawing.fillRect(0, from, 64, 32);
    }
    const style = {
      version: 8,
      sources: {
        heights: { type: "raster-dem", tiles: [picture.toDataURL()], maxzoom: 0 },
        points: { type: "geojson", data: { type: "FeatureCollection", features: [
          { type: "Feature", properties: {}, geometry: { type: "Point", coordinates: [0, -4] } },
        ] } },
      },
      layers: [
        { id: "back", type: "background", paint: { "background-color": "#000" } },
        { id: "heat", type: "heatmap", source: "points", paint: {
          "heatmap-radius": 20,
          "heatmap-color": ["interpolate", ["linear"], ["heatmap-density"], 0, "rgba(255,0,0,0)", 1, "rgba(255,0,0,1)"],
        } },
      ],
    };
    const map = new Map({ container, style, center: [0, -4], zoom: 5, pitch: 60, maxPitch: 85, attributionControl: false, interactive: false, preserveDrawingBuffer: true });
    const errors = [];
    map.on("error", ({ error }) => errors.push(error.message));
    await map.once("load");
    const look = async (terrain) => {
      map.setTerrain(terrain);
      await map.once("idle");
      const gl = map.getCanvas().getContext("webgl2");
      const all = new Uint8Array(64 * 64 * 4);
      gl.readPixels(0, 0, 64, 64, gl.RGBA, gl.UNSIGNED_BYTE, all);
      let best = { sum: 0, row: 0, run: 0 };
      for (let y = 0; y < 64; y++) {
        let sum = 0, run = 0, longest = 0;
        for (let x = 0; x < 64; x++) {
          const r = all[4 * (y * 64 + x)];
          sum += r;
          if (r > 20) { run++; if (run > longest) longest = run; } else run = 0;
        }
        if (sum > best.sum) best = { sum, row: y, run: longest };
      }
      return best;
    };
    const flat = await look();
    const hilly = await look({ source: "heights", exaggeration: 100 });
    map.remove();
    return { flat, hilly, errors };
  });
  assert.deepEqual(seen.errors, []);
  assert.ok(seen.flat.sum > 0 && seen.hilly.sum > 0, `${JSON.stringify(seen)}`);
  assert.ok(seen.flat.run >= 8 && seen.hilly.run >= 8, `${JSON.stringify(seen)}`);
  assert.notEqual(seen.flat.row, seen.hilly.row);
});
