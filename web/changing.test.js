import assert from "node:assert/strict";
import { after, test } from "node:test";
import { openBrowser } from "../tests/browser/open_browser.js";

const browser = await openBrowser({});
after(() => browser.close());

// Every function below runs in the page, so each has to bring all it needs.

test("layers, sources and their data change while the map runs", async () => {
  const seen = await browser.run(async ({ Map }) => {
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 100px; height: 100px";
    const map = new Map({ container, style: { version: 8, name: "mine", sources: {}, layers: [] }, preserveDrawingBuffer: true });
    const look = async () => {
      await map.once("idle");
      const pixel = new Uint8Array(4);
      const gl = map.getCanvas().getContext("webgl2");
      gl.readPixels(50, 50, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
      return pixel.join();
    };
    let early;
    try { map.addLayer({ id: "a", type: "background" }); } catch (error) { early = error.message; }
    await map.once("load");
    const dot = (lng) => ({ type: "Feature", properties: { kind: "x" }, geometry: { type: "Point", coordinates: [lng, 0] } });
    const seen = [];
    map.addSource("dots", { type: "geojson", data: dot(0) });
    map.addLayer({ id: "dots", type: "circle", source: "dots", paint: { "circle-color": "#ff0000", "circle-radius": 20 } });
    seen.push(await look());
    map.addLayer({ id: "back", type: "background", paint: { "background-color": "#0000ff" } }, "dots");
    map.setPaintProperty("dots", "circle-color", ["match", ["get", "kind"], "x", "#00ff00", "#000000"]);
    seen.push(await look());
    map.setPaintProperty("dots", "circle-color", ["match", ["get", "kind"], "x", "#ffffff", "#000000"]);
    seen.push(await look());
    const dots = map.getSource("dots").setData(dot(170));
    const kept = [dots._data, dots.serialize().data, map.getSource("dots").serialize().data].every((data) => JSON.stringify(data) === JSON.stringify(dot(170)));
    seen.push(await look());
    map.getSource("dots").setData(dot(0));
    map.setFilter("dots", ["==", "kind", "y"]);
    seen.push(await look());
    map.setFilter("dots", null).setLayoutProperty("back", "visibility", "none").removeLayer("dots").removeSource("dots");
    seen.push(await look());
    const layer = map.getLayer("back");
    const left = { style: map.getStyle(), color: map.getPaintProperty("back", "background-color"), seen: map.getLayoutProperty("back", "visibility"),
      filter: map.getFilter("back") === undefined, gone: map.getLayer("dots") === undefined && map.getSource("dots") === undefined };
    const errors = [];
    map.on("error", ({ error }) => errors.push(error.message));
    map.removeLayer("dots").setPaintProperty("back", "background-color", 3);
    map.remove();
    return { early, seen, kept, layer, left, errors };
  });
  const back = { id: "back", type: "background", paint: { "background-color": "#0000ff" }, layout: { visibility: "none" } };
  assert.deepEqual(seen, {
    early: "addLayer: the style is not loaded yet",
    kept: true,
    seen: ["255,0,0,255", "0,255,0,255", "255,255,255,255", "0,0,255,255", "0,0,255,255", "0,0,0,0"],
    layer: back,
    left: { style: { version: 8, name: "mine", sources: {}, layers: [back] }, color: "#0000ff", seen: "none", filter: true, gone: true },
    errors: ['removeLayer: layer "dots" is not in the style', 'setPaintProperty: layer "back".paint.background-color must be color, not number'],
  });
});

test("many changes leave nothing behind on the graphics card", async () => {
  const [made, dropped] = await browser.run(async ({ Map }) => {
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 100px; height: 100px";
    let made = 0;
    let dropped = 0;
    const real = WebGL2RenderingContext.prototype;
    for (const kind of ["Buffer", "Texture"]) {
      const { [`create${kind}`]: create, [`delete${kind}`]: drop } = real;
      real[`create${kind}`] = function () { made++; return create.call(this); };
      real[`delete${kind}`] = function (one) { dropped++; return drop.call(this, one); };
    }
    const dot = (n) => ({ type: "Feature", properties: { n }, geometry: { type: "Point", coordinates: [n, 0] } });
    const map = new Map({ container, style: { version: 8, sources: { dots: { type: "geojson", data: dot(0) } }, layers: [{ id: "a", type: "circle", source: "dots" }] } });
    await map.once("load");
    for (let i = 0; i < 30; i++) {
      map.setPaintProperty("a", "circle-radius", ["+", ["get", "n"], i]).setFilter("a", ["<", "n", 50 + i]);
      if (i % 3 === 0) map.getSource("dots").setData(dot(i));
      map.resize();
    }
    map.remove();
    return [made, dropped];
  });
  assert.ok(made > 50, `made ${made}`);
  assert.ok(made - dropped < 6, `${made} made, ${dropped} dropped`);
});

test("a page says something about one feature, and only that looks different", async () => {
  const seen = await browser.run(async ({ Map }) => {
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 100px; height: 100px";
    const area = (id, west) => ({ type: "Feature", id, properties: {}, geometry: { type: "Polygon", coordinates: [[[west, -40], [west + 40, -40], [west + 40, 40], [west, 40], [west, -40]]] } });
    const map = new Map({ container, style: { version: 8, sources: {}, layers: [] }, preserveDrawingBuffer: true });
    const errors = [];
    map.on("error", ({ error }) => errors.push(error.message));
    await map.once("load");
    map.addSource("areas", { type: "geojson", data: { type: "FeatureCollection", features: [area(1, -45), area("2", 5)] } });
    map.setFeatureState({ source: "areas", id: 2 }, { on: true }); // No layer uses it yet.
    map.addLayer({ id: "areas", type: "fill", source: "areas", paint: { "fill-color": ["case", ["boolean", ["feature-state", "on"], false], "#ff0000", "#0000ff"] } });
    const look = async () => {
      await map.once("idle");
      const gl = map.getCanvas().getContext("webgl2");
      return [41, 59].map((x) => { const pixel = new Uint8Array(4); gl.readPixels(x, 50, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel); return pixel.slice(0, 3).join(); }).join(" ");
    };
    const looks = [await look()];
    map.setFeatureState({ source: "areas", id: 1 }, { on: true, count: 3 });
    looks.push(await look());
    const states = [map.getFeatureState({ source: "areas", id: "1" }), map.queryRenderedFeatures([41, 50])[0].state];
    map.removeFeatureState({ source: "areas", id: 1 }, "on");
    looks.push(await look());
    map.removeFeatureState({ source: "areas" });
    looks.push(await look());
    states.push(map.getFeatureState({ source: "areas", id: 1 }));
    map.setFeatureState({ source: "other", id: 1 }, { on: true });
    map.setFeatureState({ source: "areas" }, { on: true });
    map.remove();
    return { looks, states, errors };
  });
  assert.deepEqual(seen.looks, ["0,0,255 255,0,0", "255,0,0 255,0,0", "0,0,255 255,0,0", "0,0,255 0,0,255"]);
  assert.deepEqual(seen.states, [{ on: true, count: 3 }, { on: true, count: 3 }, {}]);
  assert.deepEqual(seen.errors, ['setFeatureState: source "other" is not in the style', "setFeatureState: the feature has no id"]);
});

test("a map shows only what is within an area, and finds that too", async () => {
  const seen = await browser.run(async ({ Map }) => {
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 256px; height: 256px";
    const line = (name, coordinates) => ({ type: "Feature", properties: { name }, geometry: { type: "LineString", coordinates } });
    const point = (name, coordinates) => ({ type: "Feature", properties: { name }, geometry: { type: "Point", coordinates } });
    const features = [point("in", [10, 10]), point("in the hole", [25, 25]), point("out", [-10, 10]), line("all in", [[5, 5], [5, 45]]), line("over the edge", [[45, 5], [60, 5]])];
    const area = { type: "Polygon", coordinates: [[[0, 0], [50, 0], [50, 50], [0, 50], [0, 0]], [[20, 20], [30, 20], [30, 30], [20, 30], [20, 20]]] };
    const map = new Map({ container, center: [20, 20], zoom: 1, style: { version: 8, sources: { s: { type: "geojson", data: { type: "FeatureCollection", features } } }, layers: [
      { id: "lines", type: "line", source: "s", filter: ["within", area], paint: { "line-width": 3 } },
      { id: "dots", type: "circle", source: "s", filter: ["==", ["geometry-type"], "Point"], paint: { "circle-radius": ["case", ["within", area], 9, 2] } }] } });
    await map.once("idle");
    const names = (found) => [...new Set(found.map(({ properties }) => properties.name))].sort();
    // A dot that is 9 pixels wide is found 7 pixels beside its middle, and one of 2 is not.
    const beside = ([x, y]) => names(map.queryRenderedFeatures([map.project([x, y]).x, map.project([x, y]).y - 7], { layers: ["dots"] }));
    const found = [names(map.queryRenderedFeatures({ layers: ["lines"] })), beside([10, 10]), beside([25, 25]), names(map.querySourceFeatures("s", { filter: ["within", area] }))];
    map.remove();
    return found;
  });
  assert.deepEqual(seen, [["all in"], ["in"], [], ["all in", "in"]]);
});

test("a page gives the style values that its layers use", async () => {
  const seen = await browser.run(async ({ Map }) => {
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 100px; height: 100px";
    const layers = [{ id: "back", type: "background", paint: { "background-color": ["global-state", "color"] } }];
    const map = new Map({ container, style: { version: 8, state: { color: { default: "#ff0000" } }, sources: {}, layers }, preserveDrawingBuffer: true });
    const look = async () => {
      await map.once("idle");
      const pixel = new Uint8Array(4);
      const gl = map.getCanvas().getContext("webgl2");
      gl.readPixels(50, 50, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
      return pixel.join();
    };
    const seen = [await look(), map.getGlobalState()];
    map.setGlobalStateProperty("color", "#00ff00");
    seen.push(await look(), map.getGlobalState(), map.getPaintProperty("back", "background-color"));
    map.setGlobalStateProperty("color", null);
    seen.push(await look());
    const style = map.getStyle();
    map.setStyle(style, { globalState: { color: "#0000ff" } });
    seen.push(await look());
    map.remove();
    const other = new Map({ container, style, globalState: { color: "#ffff00" } });
    await other.once("load");
    seen.push(other.getGlobalState());
    other.remove();
    return seen;
  });
  assert.deepEqual(seen, ["255,0,0,255", { color: "#ff0000" }, "0,255,0,255", { color: "#00ff00" }, ["global-state", "color"], "255,0,0,255", "0,0,255,255", { color: "#ffff00" }]);
});
