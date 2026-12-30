import assert from "node:assert/strict";
import { after, test } from "node:test";
import { openBrowser } from "../tests/browser/open_browser.js";

const browser = await openBrowser({});
after(() => browser.close());

const data = { type: "FeatureCollection", features: [{
  type: "Feature", properties: {},
  geometry: { type: "Polygon", coordinates: [[[0.0196, 0.0197], [0.0204, 0.0197], [0.0204, 0.0203], [0.0196, 0.0203], [0.0196, 0.0197]]] },
}] };

/** Runs in the page: draws a red building and tells the brightness of its wall from top to bottom. */
async function draw({ Map }, { data, changes = [] }) {
  const container = document.body.appendChild(document.createElement("div"));
  container.style.cssText = "width: 256px; height: 256px";
  const map = new Map({ container, style: {
    version: 8, sources: { houses: { type: "geojson", data } },
    layers: [
      { id: "back", type: "background", paint: { "background-color": "white" } },
      { id: "houses", type: "fill-extrusion", source: "houses", paint: { "fill-extrusion-color": "#ff0000", "fill-extrusion-height": 40 } },
    ],
  }, center: [0.02, 0.02], zoom: 17, pitch: 60, preserveDrawingBuffer: true });
  const errors = [];
  map.on("error", ({ error }) => errors.push(error.message));
  await map.once("idle");
  const gl = map.getCanvas().getContext("webgl2");
  const ratio = map.getCanvas().width / 256;
  const look = () => {
    const wall = [];
    for (let y = 0; y < 256; y++) {
      const pixel = new Uint8Array(4);
      gl.readPixels(Math.round(128 * ratio), map.getCanvas().height - Math.round((y + 0.5) * ratio), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
      if (pixel[0] > 10 && pixel[0] < 220 && pixel[1] < 40 && pixel[2] < 40) wall.push([y, pixel[0]]);
    }
    return [wall[0]?.[1] ?? 0, wall[wall.length - 1]?.[1] ?? 0];
  };
  const seen = [look()];
  for (const [name, ...given] of changes) {
    if (name === "zoom") { map.setZoom(given[0]); } else { map[name](...given); }
    await map.once("idle");
    seen.push(look());
  }
  const property = map.getPaintProperty("houses", "fill-extrusion-ambient-occlusion-wall-intensity");
  map.remove();
  return { seen, errors, property };
}

test("walls darken near the ground at runtime and by zoom", async () => {
  const { seen, errors, property } = await browser.run(draw, { data, changes: [
    ["setPaintProperty", "houses", "fill-extrusion-ambient-occlusion-wall-intensity", 1],
    ["setPaintProperty", "houses", "fill-extrusion-ambient-occlusion-wall-radius", 10],
    ["setPaintProperty", "houses", "fill-extrusion-ambient-occlusion-wall-intensity", ["interpolate", ["linear"], ["zoom"], 16, 0, 17, 1]],
    ["zoom", 16],
  ] });
  assert.deepEqual(errors, []);
  const [[top0, bottom0], [top1, bottom1], [top2, bottom2], [top3, bottom3], [top4, bottom4]] = seen;
  assert.ok(top0 > 40 && Math.abs(top0 - bottom0) <= 2, `${top0} ${bottom0}`);
  assert.ok(top1 - bottom1 > 20, `${top1} ${bottom1}`);
  assert.ok(top2 - bottom2 > 20, `${top2} ${bottom2}`);
  assert.ok(top3 - bottom3 > 20, `${top3} ${bottom3}`);
  assert.ok(Math.abs(top4 - bottom4) <= 2, `${top4} ${bottom4}`);
  assert.deepEqual(property, ["interpolate", ["linear"], ["zoom"], 16, 0, 17, 1]);
});

test("ambient occlusion values out of range are refused with their places", async () => {
  const refused = await browser.run(async ({ Map }, { data }) => {
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 64px; height: 64px";
    const map = new Map({ container, style: {
      version: 8, sources: { houses: { type: "geojson", data } },
      layers: [{ id: "houses", type: "fill-extrusion", source: "houses" }],
    } });
    const errors = [];
    map.on("error", ({ error }) => errors.push(error.message));
    await map.once("load");
    map.setPaintProperty("houses", "fill-extrusion-ambient-occlusion-wall-intensity", 2);
    map.setPaintProperty("houses", "fill-extrusion-ambient-occlusion-wall-radius", -1);
    map.setPaintProperty("houses", "fill-extrusion-ambient-occlusion-ground-intensity", 1.5);
    map.setPaintProperty("houses", "fill-extrusion-ambient-occlusion-ground-radius", -2);
    map.remove();
    return errors;
  }, { data });
  assert.deepEqual(refused, [
    'setPaintProperty: layer "houses".paint.fill-extrusion-ambient-occlusion-wall-intensity must be from 0 to 1',
    'setPaintProperty: layer "houses".paint.fill-extrusion-ambient-occlusion-wall-radius must be at least 0',
    'setPaintProperty: layer "houses".paint.fill-extrusion-ambient-occlusion-ground-intensity must be from 0 to 1',
    'setPaintProperty: layer "houses".paint.fill-extrusion-ambient-occlusion-ground-radius must be at least 0',
  ]);
});
