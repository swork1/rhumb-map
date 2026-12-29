import assert from "node:assert/strict";
import { after, test } from "node:test";
import { openBrowser } from "../tests/browser/open_browser.js";

const browser = await openBrowser({});
after(() => browser.close());

// Every function below runs in the page, so each has to bring all it needs.

test("a map with room at its side looks like a part of a wider one, also tilted", async () => {
  const seen = await browser.run(async ({ Map }) => {
    const spot = (coordinates, name) => ({ type: "Feature", properties: { name }, geometry: { type: "Point", coordinates } });
    const line = { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: [[-20, -9], [2, 3], [25, 5]] } };
    const area = { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [[[-8, 2], [6, 2], [6, 14], [-8, 14], [-8, 2]]] } };
    const style = {
      version: 8, sources: { all: { type: "geojson", data: { type: "FeatureCollection", features: [spot([-6, -4], "A"), spot([9, -6], "B"), line, area] } } },
      sky: { "sky-color": "#80c0ff", "horizon-color": "#ffffff", "fog-color": "#ffeecc" },
      layers: [
        { id: "back", type: "background", paint: { "background-color": "#dddddd" } },
        { id: "area", type: "fill", source: "all", filter: ["==", "$type", "Polygon"], paint: { "fill-color": "#40a040" } },
        { id: "line", type: "line", source: "all", filter: ["==", "$type", "LineString"], paint: { "line-width": 12, "line-color": "#a04040" } },
        { id: "dots", type: "circle", source: "all", filter: ["==", "$type", "Point"], paint: { "circle-radius": 14, "circle-pitch-alignment": "map" } },
        { id: "names", type: "symbol", source: "all", filter: ["==", "$type", "Point"], layout: { "text-field": ["get", "name"], "text-pitch-alignment": "map" }, paint: { "text-color": "#ffffff" } },
      ],
    };
    const look = async (width, padding, view) => {
      const container = document.body.appendChild(document.createElement("div"));
      container.style.cssText = `width: ${width}px; height: 200px`;
      const map = new Map({ container, style, center: [0, 0], zoom: 3, pixelRatio: 1, fadeDuration: 0, attributionControl: false, preserveDrawingBuffer: true, maxPitch: 85, ...view });
      if (padding) map.setPadding(padding);
      await map.once("idle");
      const gl = map.getCanvas().getContext("webgl2");
      const pixels = new Uint8Array(4 * 200 * 200);
      gl.readPixels(0, 0, 200, 200, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      map.remove();
      return pixels;
    };
    const results = [];
    for (const view of [{}, { bearing: 30, pitch: 55 }, { bearing: -20, pitch: 80 }]) {
      const [part, whole, plain] = [await look(200, { left: 100 }, view), await look(300, undefined, view), await look(200, undefined, view)];
      const apart = (a, b) => a.reduce((sum, n, i) => sum + (Math.abs(n - b[i]) > 24), 0) / a.length;
      results.push([apart(part, whole), apart(part, plain)]);
    }
    return results;
  });
  for (const [same, other] of seen) assert.ok(same < 0.002 && other > 0.01, JSON.stringify(seen));
});

test("room at the top or bottom does not make lines and circles thicker", async () => {
  const seen = await browser.run(async ({ Map }) => {
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 200px; height: 200px";
    const at = (type, coordinates) => ({ type: "geojson", data: { type, coordinates } });
    const map = new Map({ container, center: [0, 0], zoom: 3, pitch: 60, pixelRatio: 1, attributionControl: false, preserveDrawingBuffer: true, style: { version: 8,
      sources: { line: at("LineString", [[-90, 0], [90, 0]]), dot: at("Point", [0, 0]) },
      layers: [{ id: "line", type: "line", source: "line", paint: { "line-width": 40, "line-color": "#ff0000" } },
        { id: "dot", type: "circle", source: "dot", layout: { visibility: "none" }, paint: { "circle-radius": 20, "circle-color": "#ff0000", "circle-pitch-alignment": "map" } }] } });
    const results = [];
    await map.once("idle");
    for (const shown of ["line", "dot"]) {
      for (const layer of ["line", "dot"]) map.setLayoutProperty(layer, "visibility", layer === shown ? "visible" : "none");
      for (const padding of [{ top: 0, bottom: 0 }, { top: 100 }, { top: 0, bottom: 100 }]) {
        map.setPadding(padding);
        await map.once("idle");
        const gl = map.getCanvas().getContext("webgl2");
        const column = new Uint8Array(800);
        gl.readPixels(100, 0, 1, 200, gl.RGBA, gl.UNSIGNED_BYTE, column);
        const red = Array.from({ length: 200 }, (_, i) => column[4 * i + 3]).map((alpha, i) => [alpha, 199.5 - i]).filter(([alpha]) => alpha > 127);
        results.push([shown, map.project([0, 0]).y, red.length, red.reduce((sum, [, y]) => sum + y, 0) / red.length]);
      }
    }
    map.remove();
    return results;
  });
  assert.deepEqual(seen.map(([, y]) => Math.round(y)), [100, 150, 50, 100, 150, 50]);
  // Half of 40 pixels, as it is tilted by 60 degrees.
  for (const [shown, y, thick, middle] of seen) assert.ok(Math.abs(thick - 20) <= 1 && Math.abs(middle - y) < 1.5, JSON.stringify([shown, y, thick, middle]));
});

test("the room at the edges stays, changes smoothly, and events have what the page adds", async () => {
  const seen = await browser.run(async ({ Map }) => {
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 400px; height: 300px";
    const map = new Map({ container, center: [10, 20], zoom: 4, attributionControl: false, style: { version: 8, sources: {}, layers: [] } });
    await map.once("idle");
    const heard = [];
    for (const type of ["movestart", "move", "moveend"]) map.on(type, (event) => heard.push([type, event.mine ?? null, event.type]));
    const first = map.getPadding();
    map.setPadding({ left: 100, top: 20 }, { mine: 1 });
    const { x, y } = map.project([10, 20]);
    const second = map.getPadding();
    map.setCenter([11, 20]);
    const jumped = heard.splice(0);
    map.easeTo({ padding: { left: 0 }, duration: 60, essential: true }, { mine: 2 });
    const during = [];
    map.on("move", () => during.push(map.getPadding().left));
    await map.once("moveend");
    const last = map.getPadding();
    const smooth = during.every((n, i) => n <= (during[i - 1] ?? 100));
    const eased = heard.map(([type, mine]) => `${type} ${mine}`);
    map.easeTo({ padding: 7, duration: 0 });
    const all = map.getPadding();
    const fitted = map.cameraForBounds([[0, 0], [10, 10]], { padding: 10 }).zoom;
    map.setPadding(0);
    const plain = map.cameraForBounds([[0, 0], [10, 10]], { padding: 17 }).zoom;
    map.remove();
    return { first, second, x, y, jumped, last, eased: [...new Set(eased)], smooth, all, same: Math.abs(fitted - plain) < 1e-9 };
  });
  assert.deepEqual({ ...seen, x: Math.round(seen.x), y: Math.round(seen.y) }, {
    first: { top: 0, right: 0, bottom: 0, left: 0 }, second: { top: 20, right: 0, bottom: 0, left: 100 }, x: 250, y: 160,
    jumped: [["movestart", 1, "movestart"], ["move", 1, "move"], ["moveend", 1, "moveend"], ["movestart", null, "movestart"], ["move", null, "move"], ["moveend", null, "moveend"]],
    last: { top: 20, right: 0, bottom: 0, left: 0 }, eased: ["movestart 2", "move 2", "moveend 2"], smooth: true, all: { top: 7, right: 7, bottom: 7, left: 7 }, same: true,
  });
});
