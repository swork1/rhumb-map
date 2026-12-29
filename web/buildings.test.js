import assert from "node:assert/strict";
import { after, test } from "node:test";
import { openBrowser } from "../tests/browser/open_browser.js";

const browser = await openBrowser({});
after(() => browser.close());

const square = (west, south, east, north, properties) => ({
  type: "Feature", properties, geometry: { type: "Polygon", coordinates: [[[west, south], [east, south], [east, north], [west, north], [west, south]]] },
});
const data = { type: "FeatureCollection", features: [square(-0.0004, -0.0001, 0.0004, 0.0003, { high: 40, color: "#ff0000" }), square(-0.0002, -0.0004, 0.0002, -0.0002, { high: 10, color: "#0000ff" })] };

/** Runs in the page: draws buildings on white, and tells the colors at some points after each change. */
async function draw({ Map }, { data, paint, camera, points, changes = [] }) {
  const container = document.body.appendChild(document.createElement("div"));
  container.style.cssText = "width: 256px; height: 256px";
  const layers = [
    { id: "back", type: "background", paint: { "background-color": "white" } },
    { id: "houses", type: "fill-extrusion", source: "houses", paint: { "fill-extrusion-height": ["get", "high"], "fill-extrusion-color": ["get", "color"], ...paint } },
  ];
  const map = new Map({ container, style: { version: 8, sources: { houses: { type: "geojson", data } }, layers }, center: [0, 0], zoom: 17, ...camera, preserveDrawingBuffer: true });
  const errors = [];
  map.on("error", ({ error }) => errors.push(error.message));
  await map.once("idle");
  const gl = map.getCanvas().getContext("webgl2");
  const look = () => points.map(([x, y]) => { const pixel = new Uint8Array(4); gl.readPixels(x, 255 - y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel); return [...pixel.subarray(0, 3)]; });
  const seen = [look()];
  for (const [name, ...given] of changes) { map[name](...given); await map.once("idle"); seen.push(look()); }
  const light = map.getLight();
  map.remove();
  return { seen, errors, light };
}

test("a near building hides a far one, and walls are darker than roofs", async () => {
  const points = [[128, 40], [128, 115], [128, 155], [10, 250]];
  const { seen: [[roof, wall, near, beside]], errors } = await browser.run(draw, { data, camera: { pitch: 60 }, points });
  assert.deepEqual(errors, []);
  assert.ok(roof[0] > 250 && wall[0] < roof[0] - 20 && wall[0] > 100, `${roof} and ${wall}`);
  assert.ok(near[2] > 200 && near[0] < 30, `${near}`);
  assert.deepEqual(beside, [255, 255, 255]);
});

test("a layer that is seen through shows the map, but not its own walls behind", async () => {
  const points = [[128, 40], [128, 115], [128, 155]];
  const { seen: [solid, clear] } = await browser.run(draw, { data, camera: { pitch: 60 }, points, changes: [["setPaintProperty", "houses", "fill-extrusion-opacity", 0.5]] });
  solid.forEach((color, i) => color.forEach((part, j) => assert.ok(Math.abs(clear[i][j] - (part + 255) / 2) <= 2, `${color} and ${clear[i]}`)));
});

test("the light can change", async () => {
  const points = [[128, 115]];
  const light = { anchor: "map", intensity: 1, color: "white", position: [1, 0, 0] };
  const { seen: [[usual], [above], [again]], light: last } = await browser.run(draw, { data, camera: { pitch: 60 }, points, changes: [["setLight", light], ["setLight", null]] });
  assert.ok(usual[0] > 100 && above[0] === 0, `${usual} and ${above}`);
  assert.deepEqual(again, usual);
  assert.equal(last, undefined);
});

test("a wall that looks west is shaded like the others", async () => {
  const points = [[128, 115]];
  const { seen: [[wall], [dark]] } = await browser.run(draw, { data, camera: { pitch: 60, bearing: 90 }, points, changes: [["setLight", { intensity: 1 }]] });
  assert.ok(wall[0] > 185 && wall[0] < 205, `${wall}`);
  assert.ok(dark[0] > 155 && dark[0] < 175, `${dark}`);
});

test("a building is found where its roof and walls are seen", async () => {
  const found = await browser.run(async ({ Map }, { data }) => {
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 256px; height: 256px";
    const map = new Map({ container, style: { version: 8, sources: { houses: { type: "geojson", data } }, layers: [
      { id: "houses", type: "fill-extrusion", source: "houses", paint: { "fill-extrusion-height": ["get", "high"] } }] }, center: [0, 0], zoom: 17, pitch: 60 });
    await map.once("idle");
    const at = (x, y) => map.queryRenderedFeatures([x, y], { layers: ["houses"] }).map((f) => f.properties.high);
    const roof = at(128, 58), wall = at(128, 115), near = at(128, 155), beside = at(10, 250);
    map.remove();
    return { roof, wall, near, beside };
  }, { data });
  assert.deepEqual(found.roof, [40]);
  assert.deepEqual(found.wall, [40]);
  assert.deepEqual(found.near, [10]);
  assert.deepEqual(found.beside, []);
});

test("a high building is seen when the ground below it is not", async () => {
  // Its own tile is behind the lower edge of the screen.
  const high = { type: "FeatureCollection", features: [square(-0.001, -0.003, 0.001, -0.0028, { high: 90, color: "#ff0000" })] };
  const { seen: [[color]] } = await browser.run(draw, { data: high, camera: { pitch: 60, center: [0, -0.0015] }, points: [[128, 160]] });
  assert.ok(color[0] > 100 && color[1] < 30, `${color}`);
});
