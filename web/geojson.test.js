import assert from "node:assert/strict";
import { after, test } from "node:test";
import { openBrowser } from "../tests/browser/open_browser.js";

const cross = { type: "MultiLineString", coordinates: [[[-90, 0], [90, 0]], [[0, -60], [0, 60]]] };
const browser = await openBrowser({ files: { "/cross.geojson": JSON.stringify(cross), "/broken.geojson": '{"type": "Cross"}' } });
after(() => browser.close());

/** Runs in the page: the color in the middle of a map with this data as a line, and what went wrong. */
async function draw({ Map }, { data, good = null }) {
  const container = document.body.appendChild(document.createElement("div"));
  container.style.cssText = "width: 100px; height: 100px";
  const style = { version: 8, sources: { own: { type: "geojson", data }, ...(good && { good: { type: "geojson", data: good } }) }, layers: [
    { id: "a", type: "line", source: "own", paint: { "line-color": "#ff0000", "line-width": 6 } },
    ...(good ? [{ id: "b", type: "line", source: "good", paint: { "line-color": "#00ff00", "line-width": 6 } }] : [])] };
  const map = new Map({ container, style, preserveDrawingBuffer: true });
  const problems = [];
  map.on("error", ({ error, sourceId }) => problems.push({ message: error.message, sourceId }));
  await map.once("idle");
  const pixel = new Uint8Array(4);
  const gl = map.getCanvas().getContext("webgl2");
  gl.readPixels(50, 50, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
  map.remove();
  return { pixel: [...pixel], problems };
}

test("GeoJSON is drawn, from the style and from an address", async () => {
  for (const data of [cross, "/cross.geojson"]) {
    assert.deepEqual(await browser.run(draw, { data }), { pixel: [255, 0, 0, 255], problems: [] });
  }
});

test("GeoJSON that is broken or missing is told, and the map goes on", async () => {
  for (const [data, message] of [
    ["/broken.geojson", "/broken.geojson: has a Cross without coordinates"],
    ["/none.geojson", "/none.geojson: the server answered 404"],
    [42, 'the data of source "own" has something that is not an object'],
  ]) {
    assert.deepEqual(await browser.run(draw, { data }), {
      pixel: [0, 0, 0, 0], problems: [{ message, sourceId: "own" }],
    });
  }
});

test("a broken source is empty and the rest of the map is drawn", async () => {
  assert.deepEqual(await browser.run(draw, { data: "/broken.geojson", good: cross }), {
    pixel: [0, 255, 0, 255], problems: [{ message: "/broken.geojson: has a Cross without coordinates", sourceId: "own" }],
  });
});
