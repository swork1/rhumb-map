import assert from "node:assert/strict";
import { after, test } from "node:test";
import { openBrowser } from "../tests/browser/open_browser.js";

// A 1x1 blue PNG, and a one-line vector tile across the middle of layer "roads".
const BLUE = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPj/HwADBwIAMCbHYQAAAABJRU5ErkJggg==", "base64");
const ROAD = Buffer.from("Ghp4AgoFcm9hZHMSDBgCIggJAIAgCoBAACiAIA==", "base64");
const browser = await openBrowser({ files: { "/tiles/0/0/0.png": BLUE, "/tiles/0/0/0.mvt": ROAD } });
after(() => browser.close());

/** Runs in the page: makes a map, does what `does` says, and tells the edges of what can be seen after each step. */
async function use({ Map }, { options, does }) {
  const container = document.body.appendChild(document.createElement("div"));
  container.style.cssText = "width: 400px; height: 300px";
  const style = { version: 8, sources: {}, layers: [{ id: "back", type: "background" }] };
  const map = new Map({ container, style, center: [100, 60], zoom: 5, ...options });
  await map.once("idle");
  const heard = [];
  for (const type of ["movestart", "zoomstart", "moveend"]) map.on(type, () => heard.push(type));
  const look = () => [...map.getBounds().toArray().flat(), map.getZoom()].map((n) => Math.round(n * 1e6) / 1e6);
  const seen = [look()];
  for (const [name, ...given] of does) {
    map[name](...given);
    seen.push(look());
  }
  const area = map.getMaxBounds();
  const last = { seen, heard, area: area && area.toArray(), copies: map.getRenderWorldCopies() };
  map.remove();
  return last;
}

test("a map stays inside its maxBounds until they are taken away", async () => {
  const area = [[0, 10], [40, 40]];
  const { seen, heard, area: after } = await browser.run(use, { options: { maxBounds: area }, does: [
    ["jumpTo", { center: [-90, -60] }], ["setZoom", 0], ["setMaxBounds", null], ["jumpTo", { center: [-90, 0], zoom: 5 }],
    ["setMaxBounds", [0, 10, 40, 40]], ["setMaxBounds", area]] });
  assert.deepEqual(seen[0].slice(2, 4), [40, 40]);
  assert.deepEqual([seen[1][0], seen[1][1], seen[1][4]], [0, 10, 5]);
  const [west, south, east, north, zoom] = seen[2];
  assert.ok(west >= 0 && south >= 10 && east <= 40 && north <= 40 && zoom > 0, `${seen[2]}`);
  assert.deepEqual(seen[3], seen[2]);
  assert.ok(seen[4][0] < -90);
  assert.equal(seen[5][0], 0);
  assert.deepEqual(seen[6], seen[5]);
  assert.deepEqual(after, area);
  // Taking the limits away moves nothing, and neither does setting the same ones again.
  assert.equal(heard.filter((type) => type === "moveend").length, 4);
});

test("a map can go out below zoom 0, down to -2, unless its minZoom says otherwise", async () => {
  const { seen } = await browser.run(use, { options: { center: [0, 0], zoom: 0 }, does: [
    ["setZoom", -5], ["setMinZoom", 1], ["setZoom", -1]] });
  assert.ok(seen[1][4] < 0, `${seen[1]}`);
  assert.equal(seen[3][4], 1);
});

test("at zoom -2, vector and raster sources draw zoom 0 tiles, and minZoom resets to -2", async () => {
  const seen = await browser.run(async ({ Map }) => {
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 100px; height: 100px";
    const errors = [];
    const map = new Map({
      container, center: [0, 0], zoom: -2, interactive: false, attributionControl: false, preserveDrawingBuffer: true, fadeDuration: 0,
      style: {
        version: 8,
        sources: {
          r: { type: "raster", tiles: ["/tiles/{z}/{x}/{y}.png"], minzoom: 0, maxzoom: 0 },
          v: { type: "vector", tiles: ["/tiles/{z}/{x}/{y}.mvt"], minzoom: 0, maxzoom: 0 },
        },
        layers: [
          { id: "r", type: "raster", source: "r", paint: { "raster-fade-duration": 0 } },
          { id: "l", type: "line", source: "v", "source-layer": "roads", paint: { "line-color": "#ff0000", "line-width": 20 } },
        ],
      },
    });
    map.on("error", ({ error }) => errors.push(error.message));
    await map.once("idle");
    const gl = map.getCanvas().getContext("webgl2");
    const px = new Uint8Array(4);
    gl.readPixels(50, 50, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    const tiles = performance.getEntriesByType("resource").map((entry) => new URL(entry.name).pathname).filter((path) => path.startsWith("/tiles/"));
    const least = map.getMinZoom();
    map.setMinZoom(1);
    map.setMinZoom();
    const reset = map.getMinZoom();
    map.remove();
    return { pixel: [...px], errors, tiles, least, reset };
  });
  assert.deepEqual(seen.errors, []);
  assert.ok(seen.pixel[0] > 200 && seen.pixel[2] < 30, `expected the red line, got ${seen.pixel}`);
  assert.ok(seen.tiles.includes("/tiles/0/0/0.png") && seen.tiles.includes("/tiles/0/0/0.mvt"), `${seen.tiles}`);
  assert.ok(seen.tiles.every((path) => path.startsWith("/tiles/0/")), `${seen.tiles}`);
  assert.equal(seen.least, -2);
  assert.equal(seen.reset, -2);
});

test("without copies, the world is never narrower than the map", async () => {
  const { seen, copies } = await browser.run(use, { options: { renderWorldCopies: false, center: [0, 0], zoom: 0 }, does: [["panTo", [170, 0], { duration: 0 }], ["setRenderWorldCopies"]] });
  assert.ok(seen[0][0] >= -180 && seen[0][2] <= 180, `${seen[0]}`);
  assert.ok(Math.abs(seen[1][2] - 180) < 1e-6, `${seen[1]}`);
  assert.equal(copies, true);
});
