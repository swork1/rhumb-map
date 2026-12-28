import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { openBrowser } from "../tests/browser/open_browser.js";

const sampleRoot = join(process.cwd(), ".cache", "samples");
const commit = readdirSync(sampleRoot).find((name) => /^[0-9a-f]{7,}$/.test(name));
assert.ok(commit, "sample maps must be downloaded first");
const streetsDir = join(sampleRoot, commit, "streets");
const rhumbPath = join(sampleRoot, commit, "streets.rhumb");
const start = readFileSync(rhumbPath).subarray(0, 4096).toString("latin1");
const [, lon, lat] = /"center":\[([-\d.]+),([-\d.]+)/.exec(start);
const CENTER = [Number(lon), Number(lat)];

const files = {
  "/streets/tiles.json": JSON.stringify({ tiles: ["{z}-{x}-{y}.mvt"], minzoom: 12, maxzoom: 14, attribution: "Streets" }),
  "/bad.json": "{not json",
  "/corrupt/12-801-1571.mvt": new Uint8Array([0xff, 0xff, 0xff, 0xff]),
};
for (const name of readdirSync(streetsDir)) {
  files[`/streets/${name}`] = readFileSync(join(streetsDir, name));
}

const browser = await openBrowser({ files });
after(() => browser.close());

test("draws real streets MVT tiles via TileJSON with fill, line, circle, symbol, query, and credits", async () => {
  const seen = await browser.run(async ({ Map }, center) => {
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 256px; height: 256px";
    const errors = [];
    const map = new Map({
      container, interactive: false, attributionControl: false, preserveDrawingBuffer: true, fadeDuration: 0,
      center, zoom: 13.4,
      style: {
        version: 8,
        sources: { s: { type: "vector", url: "/streets/tiles.json" } },
        layers: [
          { id: "bg", type: "background", paint: { "background-color": "#f8f4ec" } },
          { id: "landuse", type: "fill", source: "s", "source-layer": "landuse", paint: { "fill-color": "#e0d8c0" } },
          { id: "building", type: "fill", source: "s", "source-layer": "building", paint: { "fill-color": "#b09080" } },
          { id: "roads", type: "line", source: "s", "source-layer": "transportation", paint: { "line-color": "#404040", "line-width": 2 } },
          { id: "poi", type: "circle", source: "s", "source-layer": "poi", paint: { "circle-color": "purple", "circle-radius": 3 } },
          { id: "labels", type: "symbol", source: "s", "source-layer": "transportation_name", layout: { "text-field": ["get", "name"] } },
        ],
      },
    });
    map.on("error", ({ error }) => errors.push(error.message));
    await map.once("idle");
    const gl = map.getCanvas().getContext("webgl2");
    const px = new Uint8Array(256 * 256 * 4);
    gl.readPixels(0, 0, 256, 256, gl.RGBA, gl.UNSIGNED_BYTE, px);
    const colors = new Set(new Uint32Array(px.buffer)).size;
    const features = map.queryRenderedFeatures({ layers: ["building", "roads", "poi"] });
    const credits = map.getCredits();

    // Runtime addSource, removeSource, and setStyle.
    map.addSource("extra", { type: "vector", tiles: ["/streets/{z}-{x}-{y}.mvt"], minzoom: 12, maxzoom: 14 });
    map.addLayer({ id: "extra-roads", type: "line", source: "extra", "source-layer": "transportation" });
    map.removeLayer("extra-roads");
    map.removeSource("extra");
    map.setStyle({
      version: 8,
      sources: { v: { type: "vector", tiles: ["/streets/{z}-{x}-{y}.mvt"], minzoom: 12, maxzoom: 14, attribution: "Inline" } },
      layers: [{ id: "r", type: "line", source: "v", "source-layer": "transportation", paint: { "line-color": "black", "line-width": 2 } }],
    });
    await map.once("idle");
    const inlineCredits = map.getCredits();
    map.remove();
    return { errors, colors, count: features.length, hasLayer: features[0]?.sourceLayer, credits, inlineCredits };
  }, CENTER);
  assert.deepEqual(seen.errors, []);
  assert.ok(seen.colors > 4, `expected rich picture, got ${seen.colors} colors`);
  assert.ok(seen.count > 0, "expected queried features");
  assert.ok(["building", "transportation", "poi"].includes(seen.hasLayer));
  assert.deepEqual(seen.credits, ["Streets"]);
  assert.deepEqual(seen.inlineCredits, ["Inline"]);
});

test("404 vector tile is silent, bad TileJSON and corrupt MVT emit one error, and all reach idle", async () => {
  const errors = await browser.run(async ({ Map }, center) => {
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 128px; height: 128px";
    const found = [];
    for (const source of [
      { type: "vector", url: "/bad.json" },
      { type: "vector", tiles: ["/missing/{z}-{x}-{y}.mvt"], minzoom: 12, maxzoom: 12 },
      { type: "vector", tiles: ["/corrupt/{z}-{x}-{y}.mvt"], minzoom: 12, maxzoom: 12 },
    ]) {
      const map = new Map({
        container, interactive: false, attributionControl: false, fadeDuration: 0, center, zoom: 12,
        style: { version: 8, sources: { s: source }, layers: [{ id: "l", type: "fill", source: "s", "source-layer": "building" }] },
      });
      map.on("error", ({ error }) => found.push(error.message));
      await map.once("idle");
      map.remove();
    }
    return found;
  }, CENTER);
  assert.equal(errors.length, 2);
  assert.match(errors[0], /\/bad\.json:/);
  assert.match(errors[1], /^tile 12\/801\/1571:/);
});
