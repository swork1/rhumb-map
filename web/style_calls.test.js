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
    errors: ['setLayerProperty: layer "dot" has no property "nope"'],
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
      map.setProjection(5);
      const after = map.getProjection();
      map.remove();
      return { first, after, optionWarned, errors };
    } finally {
      console.warn = oldWarn;
    }
  });
  assert.deepEqual(seen, {
    first: { name: "mercator", type: "mercator" },
    after: { name: "mercator", type: "mercator" },
    optionWarned: 1,
    errors: ["setProjection: projection must be text or an object"],
  });
});
