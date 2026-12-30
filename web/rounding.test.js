import assert from "node:assert/strict";
import { after, test } from "node:test";
import { openBrowser } from "../tests/browser/open_browser.js";

const browser = await openBrowser({});
after(() => browser.close());

const square = {
  type: "Feature", properties: {},
  geometry: { type: "Polygon", coordinates: [[[0.0145, -0.0185], [0.0185, -0.0185], [0.0185, -0.0145], [0.0145, -0.0145], [0.0145, -0.0185]]] },
};
const data = { type: "FeatureCollection", features: [square] };

/** Runs in the page: draws a red square on white and tells its color near one corner. */
async function draw({ Map }, { kind, rounded, data, changes = [] }) {
  const container = document.body.appendChild(document.createElement("div"));
  container.style.cssText = "width: 256px; height: 256px";
  const layer = kind === "fill"
    ? { id: "shape", type: "fill", source: "square", paint: { "fill-color": "#ff0000", ...rounded } }
    : { id: "shape", type: "fill-extrusion", source: "square", paint: { "fill-extrusion-color": "#ff0000" }, layout: rounded };
  const map = new Map({ container, style: {
    version: 8, sources: { square: { type: "geojson", data } },
    layers: [{ id: "back", type: "background", paint: { "background-color": "white" } }, layer],
  }, center: [0.0165, -0.0165], zoom: 14, preserveDrawingBuffer: true });
  const errors = [];
  map.on("error", ({ error }) => errors.push(error.message));
  await map.once("idle");
  const gl = map.getCanvas().getContext("webgl2");
  const ratio = map.getCanvas().width / 256;
  const look = () => {
    const corner = map.project([0.0145, -0.0145]);
    const pixel = new Uint8Array(4);
    gl.readPixels(Math.round((corner.x + 2) * ratio), map.getCanvas().height - Math.round((corner.y + 2) * ratio), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
    return [...pixel.subarray(0, 3)];
  };
  const seen = [look()];
  for (const [name, ...given] of changes) {
    if (name === "zoom") { map.setZoom(given[0]); } else { map[name](...given); }
    await map.once("idle");
    seen.push(look());
  }
  const property = kind === "fill" ? map.getPaintProperty("shape", "fill-rounded-corner-distance") : map.getLayoutProperty("shape", "fill-extrusion-rounded-corner-distance");
  map.remove();
  return { seen, errors, property };
}

const sharp = (c) => c[0] > 240 && c[1] < 40 && c[2] < 40;
const round = (c) => c[0] > 240 && c[1] > 240 && c[2] > 240;

test("fill corners round at runtime and by zoom", async () => {
  const { seen, errors, property } = await browser.run(draw, { kind: "fill", rounded: {}, data, changes: [
    ["setPaintProperty", "shape", "fill-rounded-corner-distance", 200],
    ["setPaintProperty", "shape", "fill-rounded-corner-distance", ["interpolate", ["linear"], ["zoom"], 14, 0, 15, 200]],
    ["zoom", 15],
  ] });
  assert.deepEqual(errors, []);
  assert.ok(sharp(seen[0]), `${seen[0]}`);
  assert.ok(round(seen[1]), `${seen[1]}`);
  assert.ok(sharp(seen[2]), `${seen[2]}`);
  assert.ok(round(seen[3]), `${seen[3]}`);
  assert.deepEqual(property, ["interpolate", ["linear"], ["zoom"], 14, 0, 15, 200]);
});

test("fill-extrusion corners round at runtime and by zoom", async () => {
  const { seen, errors, property } = await browser.run(draw, { kind: "fill-extrusion", rounded: {}, data, changes: [
    ["setLayoutProperty", "shape", "fill-extrusion-rounded-corner-distance", 200],
    ["setLayoutProperty", "shape", "fill-extrusion-rounded-corner-distance", ["interpolate", ["linear"], ["zoom"], 14, 0, 15, 200]],
    ["zoom", 15],
  ] });
  assert.deepEqual(errors, []);
  assert.ok(sharp(seen[0]), `${seen[0]}`);
  assert.ok(round(seen[1]), `${seen[1]}`);
  assert.ok(sharp(seen[2]), `${seen[2]}`);
  assert.ok(round(seen[3]), `${seen[3]}`);
  assert.deepEqual(property, ["interpolate", ["linear"], ["zoom"], 14, 0, 15, 200]);
});

test("a tap finds a rounded corner only where the rounded shape is", async () => {
  const found = await browser.run(async ({ Map }, { data }) => {
    const look = async (rounded) => {
      const container = document.body.appendChild(document.createElement("div"));
      container.style.cssText = "width: 256px; height: 256px";
      const map = new Map({ container, style: {
        version: 8, sources: { square: { type: "geojson", data } },
        layers: [
          { id: "back", type: "background", paint: { "background-color": "white" } },
          { id: "shape", type: "fill-extrusion", source: "square", paint: { "fill-extrusion-color": "#ff0000" }, layout: rounded ? { "fill-extrusion-rounded-corner-distance": 200 } : {} },
        ],
      }, center: [0.0165, -0.0165], zoom: 14 });
      await map.once("idle");
      const corner = map.project([0.0145, -0.0145]);
      const middle = map.project([0.0165, -0.0165]);
      const inside = map.queryRenderedFeatures([middle.x, middle.y], { layers: ["shape"] }).length;
      const cut = map.queryRenderedFeatures([corner.x + 2, corner.y + 2], { layers: ["shape"] }).length;
      map.remove();
      container.remove();
      return [inside, cut];
    };
    return { sharp: await look(false), rounded: await look(true) };
  }, { data });
  assert.deepEqual(found.sharp, [1, 1]);
  assert.deepEqual(found.rounded, [1, 0]);
});

test("a negative rounding distance is refused with its property's place", async () => {
  const refused = await browser.run(async ({ Map }, { data }) => {
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 64px; height: 64px";
    const map = new Map({ container, style: {
      version: 8, sources: { square: { type: "geojson", data } },
      layers: [
        { id: "area", type: "fill", source: "square" },
        { id: "house", type: "fill-extrusion", source: "square" },
      ],
    } });
    const errors = [];
    map.on("error", ({ error }) => errors.push(error.message));
    await map.once("load");
    map.setPaintProperty("area", "fill-rounded-corner-distance", -1);
    map.setLayoutProperty("house", "fill-extrusion-rounded-corner-distance", -2);
    map.remove();
    return errors;
  }, { data });
  assert.deepEqual(refused, [
    'setPaintProperty: layer "area".paint.fill-rounded-corner-distance must be at least 0',
    'setLayoutProperty: layer "house".layout.fill-extrusion-rounded-corner-distance must be at least 0',
  ]);
});
