import assert from "node:assert/strict";
import { after, test } from "node:test";
import { openBrowser } from "../tests/browser/open_browser.js";

const browser = await openBrowser();
after(() => browser.close());

test("getLayerProperty and setLayerProperty read and change every kind of layer setting", async () => {
  const seen = await browser.run(async ({ Map }) => {
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 64px; height: 64px";
    const red = { type: "Feature", properties: { k: 1 }, geometry: { type: "Point", coordinates: [0, 0] } };
    const green = { type: "Feature", properties: { k: 2 }, geometry: { type: "Point", coordinates: [0, 0] } };
    const map = new Map({ container, preserveDrawingBuffer: true, style: {
      version: 8,
      sources: { a: { type: "geojson", data: red }, b: { type: "geojson", data: green } },
      layers: [{ id: "dot", type: "circle", source: "a", paint: { "circle-color": "#ff0000", "circle-radius": 20 } }],
    } });
    const errors = [];
    map.on("error", ({ error }) => errors.push(error.message));
    const look = async () => {
      await map.once("idle");
      const gl = map.getCanvas().getContext("webgl2");
      const pixel = new Uint8Array(4);
      gl.readPixels(32, 32, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
      return [...pixel.slice(0, 3)].join();
    };
    const first = await look();
    map.setLayerProperty("dot", "circle-color", "#00ff00").setLayerProperty("dot", "visibility", "none");
    const hidden = await look();
    map.setLayerProperty("dot", "visibility", "visible").setLayerProperty("dot", "minzoom", 1).setLayerProperty("dot", "maxzoom", 5)
      .setLayerProperty("dot", "filter", ["==", "k", 2]).setLayerProperty("dot", "source", "b");
    const props = ["circle-color", "visibility", "minzoom", "maxzoom", "filter", "source"].map((name) => map.getLayerProperty("dot", name));
    const unknown = map.getLayerProperty("dot", "unknown") === undefined && map.getLayerProperty("missing", "minzoom") === undefined;
    const atZero = await look();
    map.setZoom(2);
    const atTwo = await look();
    map.setLayerProperty("dot", "nope", 1);
    map.remove();
    return { first, hidden, props, unknown, atZero, atTwo, errors };
  });
  assert.deepEqual(seen, {
    first: "255,0,0",
    hidden: "0,0,0",
    props: ["#00ff00", "visible", 1, 5, ["==", "k", 2], "b"],
    unknown: true,
    atZero: "0,0,0",
    atTwo: "0,255,0",
    errors: [],
  });
});

test("setTransition and getTransition read, merge and validate the style transition", async () => {
  const seen = await browser.run(async ({ Map }) => {
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 64px; height: 64px";
    const map = new Map({ container });
    const withoutStyle = map.getTransition();
    const errors = [];
    map.on("error", ({ error }) => errors.push(error.message));
    map.setStyle({ version: 8, sources: {}, layers: [] });
    await map.once("load");
    const usual = map.getTransition();
    map.setTransition({ duration: 500 });
    const first = map.getTransition();
    map.setTransition({ delay: 100 });
    const second = map.getTransition();
    map.setTransition({ duration: -1 });
    map.setTransition(null);
    const reset = map.getTransition();
    map.remove();
    return { withoutStyle, usual, first, second, reset, errors };
  });
  assert.deepEqual(seen, {
    withoutStyle: null,
    usual: { duration: 300, delay: 0 },
    first: { duration: 500, delay: 0 },
    second: { duration: 500, delay: 100 },
    reset: { duration: 300, delay: 0 },
    errors: ["setTransition: transition.duration must be from 0 to 100000000"],
  });
});

test("getLayersOrder lists layer ids from bottom to top", async () => {
  const seen = await browser.run(async ({ Map }) => {
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 64px; height: 64px";
    const map = new Map({ container });
    const empty = map.getLayersOrder();
    map.setStyle({ version: 8, sources: {}, layers: [{ id: "a", type: "background" }, { id: "b", type: "background" }] });
    await map.once("load");
    const start = map.getLayersOrder();
    map.addLayer({ id: "c", type: "background" }, "b").moveLayer("a");
    const moved = map.getLayersOrder();
    map.removeLayer("c");
    const after = map.getLayersOrder();
    map.remove();
    return { empty, start, moved, after };
  });
  assert.deepEqual(seen, { empty: [], start: ["a", "b"], moved: ["c", "b", "a"], after: ["b", "a"] });
});

test("setProjection, getProjection and projection option keep mercator and warn for others", async () => {
  const seen = await browser.run(async ({ Map }) => {
    const warnings = [];
    const oldWarn = console.warn;
    console.warn = (...args) => warnings.push(args.join(" "));
    try {
      const container = document.body.appendChild(document.createElement("div"));
      container.style.cssText = "width: 64px; height: 64px";
      const map = new Map({ container, projection: "globe", style: { version: 8, sources: {}, layers: [] } });
      const errors = [];
      map.on("error", ({ error }) => errors.push(error.message));
      await map.once("load");
      const first = map.getProjection();
      const optionWarned = warnings.filter((w) => w.includes("projection")).length;
      map.setProjection("mercator").setProjection({ type: "mercator" }).setProjection({ name: "mercator" }).setProjection(null);
      map.setProjection({ name: "globe" });
      const named = map.getProjection();
      const globeWarned = warnings.filter((w) => w.includes("projection")).length;
      map.setProjection({ type: ["step", ["zoom"], "mercator", 10, "globe"] });
      const expression = map.getProjection();
      map.setProjection({ type: "globe" });
      const supportedWarned = warnings.filter((w) => w.includes("projection")).length;
      map.setProjection(5);
      const after = map.getProjection();
      map.remove();
      return { first, named, expression, after, optionWarned, globeWarned, supportedWarned, errors };
    } finally {
      console.warn = oldWarn;
    }
  });
  assert.deepEqual(seen, {
    first: { name: "mercator", type: "mercator" },
    named: { name: "globe", type: "globe" },
    expression: { type: ["step", ["zoom"], "mercator", 10, "globe"] },
    after: { name: "globe", type: "globe" },
    optionWarned: 1,
    globeWarned: 1,
    supportedWarned: 1,
    errors: ["setProjection: projection must be text or an object"],
  });
});

test("updateData merges GeoJSON diffs, updates _data and serialize, and errors without ids", async () => {
  const seen = await browser.run(async ({ Map }) => {
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 64px; height: 64px";
    const pt = (id, lng, color, code) => ({ type: "Feature", ...(id !== undefined ? { id } : {}), properties: { color, ...(code ? { code } : {}) }, geometry: { type: "Point", coordinates: [lng, 0] } });
    const map = new Map({ container, preserveDrawingBuffer: true, style: {
      version: 8,
      sources: {
        dots: { type: "geojson", data: { type: "FeatureCollection", features: [pt(1, 0, "#ff0000"), pt(2, 40, "#0000ff")] } },
        named: { type: "geojson", promoteId: "code", data: { type: "FeatureCollection", features: [pt(undefined, 0, "#ff0000", "a")] } },
        plain: { type: "geojson", data: { type: "FeatureCollection", features: [pt(undefined, 0, "#ff0000")] } },
      },
      layers: [{ id: "dots", type: "circle", source: "dots", paint: { "circle-color": ["get", "color"], "circle-radius": 20 } }],
    } });
    const errors = [];
    map.on("error", ({ error }) => errors.push(error.message));
    const look = async () => {
      await map.once("idle");
      const gl = map.getCanvas().getContext("webgl2");
      const pixel = new Uint8Array(4);
      gl.readPixels(32, 32, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
      return [...pixel.slice(0, 3)].join();
    };
    const before = await look();
    const src = map.getSource("dots");
    src.updateData({ remove: [2], update: [{ id: 1, addOrUpdateProperties: [{ key: "color", value: "#00ff00" }] }], add: [pt(3, 80, "#ffffff")] });
    const after = await look();
    const styled = map.getStyle().sources.dots.data.features.map((f) => f.id);
    const data = src._data;
    const fresh = map.getSource("dots").serialize().data;
    map.getSource("named").updateData({ update: [{ id: "a", addOrUpdateProperties: [{ key: "color", value: "#0000ff" }] }] });
    const promotedColor = map.getSource("named")._data.features[0].properties.color;
    map.getSource("plain").updateData({ remove: [1] });
    map.remove();
    return { before, after, styled, ids: data.features.map((f) => f.id), freshIds: fresh.features.map((f) => f.id), color: data.features[0].properties.color, promotedColor, errors };
  });
  assert.deepEqual(seen, {
    before: "255,0,0",
    after: "0,255,0",
    styled: [1, 3],
    ids: [1, 3],
    freshIds: [1, 3],
    color: "#00ff00",
    promotedColor: "#0000ff",
    errors: ['updateData: source "plain" has no ids to find features by'],
  });
});

test("updateData stays lazy across repeated updates, refuses filtered sources, and getLayerProperty keeps null", async () => {
  const seen = await browser.run(async ({ Map }) => {
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 64px; height: 64px";
    const map = new Map({ container, style: {
      version: 8,
      sources: {
        s: { type: "geojson", data: { type: "FeatureCollection", features: [{ type: "Feature", id: 1, properties: { n: 0 }, geometry: { type: "Point", coordinates: [0, 0] } }] } },
        f: { type: "geojson", filter: ["==", "n", 1], data: { type: "FeatureCollection", features: [{ type: "Feature", id: 1, properties: { n: 1 }, geometry: { type: "Point", coordinates: [0, 0] } }] } },
      },
      layers: [{ id: "p", type: "circle", source: "s", paint: { "circle-color": null } }],
    } });
    const errors = [];
    map.on("error", ({ error }) => errors.push(error.message));
    await map.once("load");
    const nullKept = map.getLayerProperty("p", "circle-color") === null;
    const src = map.getSource("s");
    const realParse = JSON.parse;
    let dataReads = 0;
    JSON.parse = function (text, reviver) {
      if (typeof text === "string" && text.includes("FeatureCollection")) dataReads++;
      return realParse.call(this, text, reviver);
    };
    try {
      for (let i = 1; i <= 10; i++) src.updateData({ update: [{ id: 1, addOrUpdateProperties: [{ key: "n", value: i }] }] });
      const beforeRead = dataReads;
      const n = src._data.features[0].properties.n;
      const afterRead = dataReads;
      map.getSource("f").updateData({ remove: [1] });
      map.remove();
      return { nullKept, beforeRead, n, afterRead, errors };
    } finally {
      JSON.parse = realParse;
    }
  });
  assert.deepEqual(seen, {
    nullKept: true,
    beforeRead: 0,
    n: 10,
    afterRead: 1,
    errors: ['updateData: source "f" cannot be updated with a filter'],
  });
});
