import assert from "node:assert/strict";
import { after, test } from "node:test";
import { openBrowser } from "../tests/browser/open_browser.js";

// Small MLT v1 tiles built here, so the test needs no downloaded fixtures.
const encoder = new TextEncoder();
const varint = (value) => {
  const out = [];
  let n = value;
  do {
    let b = n % 128;
    n = Math.floor(n / 128);
    if (n > 0) b |= 0x80;
    out.push(b);
  } while (n > 0);
  return out;
};
const cat = (...parts) => parts.flatMap((part) => Array.from(part));
const text = (s) => {
  const bytes = encoder.encode(s);
  return cat(varint(bytes.length), bytes);
};
const stream = (kind, encoding, count, payload, extra = []) =>
  cat([kind, encoding], varint(count), varint(payload.length), extra, payload);
const zigzag = (n) => (n >= 0 ? n * 2 : -n * 2 - 1);
const varints = (values) => values.flatMap(varint);
const zigzags = (values) => values.map(zigzag).flatMap(varint);
const uintStream = (kind, values) => stream(kind, 0x02, values.length, varints(values));
const stringColumn = (values) => {
  const bytes = values.flatMap((value) => Array.from(encoder.encode(value)));
  return cat(
    varint(2),
    uintStream(0x30, values.map((value) => encoder.encode(value).length)),
    stream(0x10, 0x00, values.length, bytes),
  );
};
const vertices = (points) => {
  const words = [];
  let px = 0;
  let py = 0;
  for (const [x, y] of points) {
    words.push(x - px, y - py);
    px = x;
    py = y;
  }
  return stream(0x13, 0x42, words.length, zigzags(words));
};
const geometryColumn = (types, extra) =>
  cat(varint(1 + extra.length), uintStream(0x30, types), ...extra);
const column = (type, name = "") => (name ? cat([type], text(name)) : [type]);
const frame = (tag, body) => cat(varint(body.length + 1), [tag], body);
const layer = (name, extent, columns, meta, data) =>
  frame(1, cat(text(name), varint(extent), varint(columns), meta, data));

const polygonData = geometryColumn([2, 2], [
  uintStream(0x32, [1, 1]),
  uintStream(0x33, [4, 4]),
  uintStream(0x34, [2, 2]),
  uintStream(0x21, [0, 1, 2, 0, 2, 3, 0, 1, 2, 0, 2, 3]),
  vertices([
    [512, 512], [3584, 512], [3584, 3584], [512, 3584],
    [2560, 2560], [3840, 2560], [3840, 3840], [2560, 3840],
  ]),
]);
const polygonLayer = layer("land", 4096, 4,
  cat(column(4), column(0), column(28, "name"), column(18, "rank")),
  cat(polygonData, uintStream(0x10, [7, 8]), stringColumn(["Park", "Annex"]), uintStream(0x10, [2, 1])));

const lineData = geometryColumn([1], [
  uintStream(0x32, [3]),
  vertices([[512, 2048], [2048, 2048], [3584, 2048]]),
]);
const lineLayer = layer("roads", 4096, 4,
  cat(column(4), column(0), column(28, "name"), column(28, "class")),
  cat(lineData, uintStream(0x10, [9]), stringColumn(["Road"]), stringColumn(["primary"])));

const pointData = geometryColumn([0], [vertices([[2048, 2048]])]);
const pointLayer = layer("dots", 4096, 4,
  cat(column(4), column(0), column(28, "name"), column(18, "rank")),
  cat(pointData, uintStream(0x10, [5]), stringColumn(["Spot"]), uintStream(0x10, [3])));

const tile = Buffer.from(cat(polygonLayer, lineLayer, pointLayer));
const files = {
  "/mlt/tiles.json": JSON.stringify({ tiles: ["{z}-{x}-{y}.mlt"], minzoom: 0, maxzoom: 0, encoding: "mlt", attribution: "MLT Test" }),
  "/mlt/0-0-0.mlt": tile,
  "/mlt/damaged/0-0-0.mlt": Buffer.from([2, 2, 1]),
  "/bad.json": JSON.stringify({ tiles: ["{z}-{x}-{y}.mlt"], encoding: "pbf" }),
};
const browser = await openBrowser({ files });
after(() => browser.close());

test("draws MLT tiles through TileJSON and inline sources, queries them, and uses promoteId", async () => {
  const seen = await browser.run(async ({ Map }) => {
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 256px; height: 256px";
    const errors = [];
    const Usual = window.Worker;
    let jobs = 0;
    window.Worker = class extends Usual { postMessage(...all) { jobs += 1; super.postMessage(...all); } };
    const makeStyle = (source) => ({
      version: 8,
      sources: { s: source },
      layers: [
        { id: "bg", type: "background", paint: { "background-color": "#ffffff" } },
        { id: "land", type: "fill", source: "s", "source-layer": "land", filter: ["==", ["get", "rank"], 2],
          paint: { "fill-color": ["case", ["boolean", ["feature-state", "hot"], false], "#ff00ff", "#00ff00"] } },
        { id: "roads", type: "line", source: "s", "source-layer": "roads", filter: ["==", ["get", "class"], "primary"],
          paint: { "line-color": "#0000ff", "line-width": 6 } },
        { id: "dots", type: "circle", source: "s", "source-layer": "dots", filter: ["==", ["get", "rank"], 3],
          paint: { "circle-color": "#ff0000", "circle-radius": 10 } },
      ],
    });
    const read = (map, x, y) => {
      const gl = map.getCanvas().getContext("webgl2");
      const pixel = new Uint8Array(4);
      gl.readPixels(x, 255 - y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
      return [...pixel.slice(0, 3)].join();
    };
    const map = new Map({
      container, interactive: false, attributionControl: false, preserveDrawingBuffer: true, fadeDuration: 0,
      center: [0, 0], zoom: 0, style: makeStyle({ type: "vector", url: "/mlt/tiles.json", promoteId: { land: "name" } }),
    });
    map.on("error", ({ error }) => errors.push(error.message));
    await map.once("idle");
    const colors = [read(map, 100, 60), read(map, 64, 128), read(map, 128, 128)];
    const credits = map.getCredits();

    map.setFeatureState({ source: "s", sourceLayer: "land", id: "Park" }, { hot: true });
    await map.once("idle");
    const hot = read(map, 100, 60);

    const land = map.querySourceFeatures("s", { sourceLayer: "land" });
    const annex = map.querySourceFeatures("s", { sourceLayer: "land", filter: ["==", ["get", "rank"], 1] });
    const roads = map.querySourceFeatures("s", { sourceLayer: "roads" });
    const renderedLand = map.queryRenderedFeatures({ layers: ["land"] });
    const renderedDots = map.queryRenderedFeatures({ layers: ["dots"] });
    const nearDot = map.queryRenderedFeatures([[124, 124], [132, 132]], { layers: ["dots"] });

    map.setStyle(makeStyle({ type: "vector", tiles: ["/mlt/{z}-{x}-{y}.mlt"], minzoom: 0, maxzoom: 0, encoding: "mlt", attribution: "Inline" }));
    await map.once("idle");
    const inlineColor = read(map, 100, 60);
    const inlineCredits = map.getCredits();
    window.Worker = Usual;
    map.remove();
    return {
      errors, jobs, colors, hot, credits, inlineColor, inlineCredits,
      counts: [land.length, annex.length, roads.length, renderedLand.length, renderedDots.length, nearDot.length],
      land: land.map(({ properties, id }) => [properties.name, properties.rank, id]),
      annex: annex.map(({ properties, id }) => [properties.name, id]),
      renderedLand: renderedLand.map(({ properties, id }) => [properties.name, id]),
      dots: renderedDots.map(({ properties, id }) => [properties.name, properties.rank, id]),
    };
  });
  assert.deepEqual(seen.errors, []);
  assert.ok(seen.jobs > 0, "the worker path was used");
  assert.deepEqual(seen.colors, ["0,255,0", "0,0,255", "255,0,0"]);
  assert.equal(seen.hot, "255,0,255");
  assert.deepEqual(seen.credits, ["MLT Test"]);
  assert.equal(seen.inlineColor, "0,255,0");
  assert.deepEqual(seen.inlineCredits, ["Inline"]);
  assert.deepEqual(seen.counts, [2, 1, 1, 1, 1, 1]);
  assert.deepEqual(seen.land, [["Park", 2, "Park"], ["Annex", 1, "Annex"]]);
  assert.deepEqual(seen.annex, [["Annex", "Annex"]]);
  assert.deepEqual(seen.renderedLand, [["Park", "Park"]]);
  assert.deepEqual(seen.dots, [["Spot", 3, 5]]);
});

test("bad TileJSON encoding is reported and a damaged MLT tile gives one tile error", async () => {
  const errors = await browser.run(async ({ Map }) => {
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 128px; height: 128px";
    const found = [];
    for (const source of [
      { type: "vector", url: "/bad.json" },
      { type: "vector", tiles: ["/mlt/damaged/{z}-{x}-{y}.mlt"], minzoom: 0, maxzoom: 0, encoding: "mlt" },
    ]) {
      const map = new Map({
        container, interactive: false, attributionControl: false, fadeDuration: 0, center: [0, 0], zoom: 0,
        style: { version: 8, sources: { s: source }, layers: [{ id: "l", type: "fill", source: "s", "source-layer": "land" }] },
      });
      map.on("error", ({ error }) => found.push(error.message));
      await map.once("idle");
      map.remove();
    }
    return found;
  });
  assert.equal(errors.length, 2);
  assert.match(errors[0], /\/bad\.json: TileJSON encoding must be "mvt" or "mlt"/);
  assert.match(errors[1], /^tile 0\/0\/0:/);
});
