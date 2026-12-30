// Moves a map drawn by our library or by MapLibre in a fixed way, and tells how long its pictures took.

import * as rhumb from "/web/index.js";
import * as maplibre from "/library/dist/maplibre-gl.mjs";

maplibre.setWorkerUrl("/library/dist/maplibre-gl-worker.mjs");

const STEPS = 90;
const side = 256;

/** Always the same numbers from 0 to 1. */
function* numbers(seed = 1) { while (true) yield (seed = (seed * 48271) % 2147483647) / 2147483647; }

/** A picture of hills, whose colors are heights as in Terrarium tiles. */
async function hills() {
  const picture = Object.assign(document.createElement("canvas"), { width: side, height: side });
  const pen = picture.getContext("2d");
  const all = pen.createImageData(side, side);
  for (let i = 0; i < side * side; i++) {
    const [x, y] = [i % side, Math.floor(i / side)].map((n) => (2 * Math.PI * n) / side);
    const meters = 1500 + 400 * Math.sin(x) * Math.cos(y) + 90 * Math.sin(7 * x + 3 * y) + 20 * Math.sin(31 * x) * Math.sin(29 * y) + 32768;
    all.data.set([meters / 256, meters % 256, (meters % 1) * 256, 255], 4 * i);
  }
  pen.putImageData(all, 0, 0);
  return URL.createObjectURL(await new Promise((done) => picture.toBlob(done)));
}

function features(count, make) {
  const next = numbers();
  return { type: "FeatureCollection", features: Array.from({ length: count }, () => make(() => next.next().value)) };
}
const points = (count = 5000) => features(count, (n) => ({ type: "Feature", properties: { weight: n() }, geometry: { type: "Point", coordinates: [n() * 0.2 - 0.1, n() * 0.2 - 0.1] } }));
/** Winding trails with many points. */
const trails = () => features(200, (n) => {
  const kind = ["butt", "round", "square"][Math.floor(n() * 3)];
  let [x, y, way] = [n() * 0.2 - 0.1, n() * 0.2 - 0.1, n() * 6];
  const coordinates = Array.from({ length: 300 }, () => [x += Math.cos(way += n() - 0.5) * 0.0004, y += Math.sin(way) * 0.0004]);
  return { type: "Feature", properties: { kind }, geometry: { type: "LineString", coordinates } };
});
let count = 0;
const buildings = () => features(5000, (n) => {
  const [x, y, w, h] = [n() * 0.08 - 0.04, n() * 0.08 - 0.04, 0.0002 + n() * 0.0003, 0.0002 + n() * 0.0003];
  return { type: "Feature", id: count++ % 5000, properties: { height: 10 + 60 * n() }, geometry: { type: "Polygon", coordinates: [[[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]]] } };
});

const picture = await hills(); // A short address: a library can copy it for each tile.
const dem = () => ({ type: "raster-dem", encoding: "terrarium", tileSize: side, maxzoom: 14, tiles: [picture] });
/** What is drawn, and from where. */
const MAPS = {
  hillshade: () => ({ zoom: 12, source: dem(), layer: { type: "hillshade" } }),
  "colors by height": () => ({ zoom: 12, source: dem(), layer: { type: "color-relief", paint: { "color-relief-color": ["interpolate", ["linear"], ["elevation"], ...Array.from({ length: 20 }, (_, i) => [1000 + i * 50, `hsl(${i * 77 % 360}, 80%, 50%)`]).flat()] } } }),
  "hillshade on 3D ground": () => ({ zoom: 12, pitch: 60, source: dem(), layer: { type: "hillshade" }, terrain: { source: "s", exaggeration: 1 } }),
  "3D ground alone": () => ({ zoom: 12, pitch: 60, source: dem(), layer: { type: "background", source: undefined, paint: { "background-color": "#9c6" } }, terrain: { source: "s", exaggeration: 1 } }),
  "3D ground in fog": () => ({ ...MAPS["3D ground alone"](), pitch: 80, sky: { "sky-color": "#8cf", "horizon-color": "#fff", "fog-color": "#fff", "fog-ground-blend": 0.2 } }),
  "photos, tilted": () => ({ zoom: 12, pitch: 60, source: { type: "raster", tileSize: side, tiles: [picture] }, layer: { type: "raster", paint: { "raster-fade-duration": 0 } } }),
  heatmap: () => ({ zoom: 12, source: { type: "geojson", data: points() }, layer: { type: "heatmap", paint: { "heatmap-weight": ["get", "weight"] } } }),
  "50000 points in clusters": () => ({ zoom: 11, source: { type: "geojson", cluster: true, data: points(50000) }, layer: { type: "circle", paint: { "circle-radius": ["step", ["coalesce", ["get", "point_count"], 1], 4, 10, 12, 100, 20] } } }),
  "lines that change color": () => ({ zoom: 12, source: { type: "geojson", lineMetrics: true, data: trails() }, layer: { type: "line", paint: { "line-width": 4, "line-gradient": ["interpolate", ["linear"], ["line-progress"], ...Array.from({ length: 20 }, (_, i) => [i / 19, `hsl(${i * 77 % 360}, 80%, 50%)`]).flat()] } } }),
  "lines with different ends and corners": () => ({ zoom: 12, source: { type: "geojson", data: trails() }, layer: { type: "line", paint: { "line-width": 6 }, layout: { "line-cap": ["get", "kind"], "line-join": ["match", ["get", "kind"], "butt", "miter", "round", "round", "bevel"] } } }),
  "lines with dashes of their own": () => ({ zoom: 12, source: { type: "geojson", data: trails() }, layer: { type: "line", paint: { "line-width": 4, "line-dasharray": ["match", ["get", "kind"], "butt", ["literal", [2, 1]], "round", ["literal", [4, 1, 1, 1]], ["literal", [1, 1]]] } } }),
  "half clear lines as one layer": () => ({ zoom: 12, source: { type: "geojson", data: trails() }, layer: { type: "line", paint: { "line-width": 6, "line-color": "#c96", "line-layer-opacity": 0.5 } } }),
  "areas that darken what is below": () => ({ zoom: 13, source: { type: "geojson", data: buildings() }, layer: { type: "fill", paint: { "fill-color": "#c96", "fill-layer-blend": "multiply" } } }),
  "names along lines": () => ({ zoom: 12, source: { type: "geojson", data: trails() }, layer: { type: "symbol", layout: { "symbol-placement": "line", "symbol-spacing": 80, "text-field": ["get", "kind"], "text-font": ["Arial"], "text-size": 12 } } }),
  "names along lines, tilted": () => ({ ...MAPS["names along lines"](), pitch: 60 }),
  "5000 sorted circles": () => ({ zoom: 12, source: { type: "geojson", data: points() }, layer: { type: "circle", paint: { "circle-radius": 8, "circle-color": ["interpolate", ["linear"], ["get", "weight"], 0, "#00f", 1, "#f00"] }, layout: { "circle-sort-key": ["get", "weight"] } } }),
  "5000 circles set by feature": () => ({ zoom: 12, source: { type: "geojson", data: points() }, layer: { type: "circle", paint: { "circle-radius": ["+", 2, ["*", 4, ["get", "weight"]]], "circle-color": ["interpolate", ["linear"], ["get", "weight"], 0, "#00f", 1, "#f00"], "circle-opacity": ["/", ["+", 0.5, ["get", "weight"]], 1.5], "circle-stroke-width": ["*", 2, ["get", "weight"]] } } }),
  "5000 circles on 3D ground": () => ({ zoom: 12, pitch: 60, sources: { s: dem(), p: { type: "geojson", data: points() } }, terrain: { source: "s", exaggeration: 1 }, layer: { type: "circle", source: "p", paint: { "circle-radius": 8, "circle-color": "#c00" } } }),
  "names raised on 3D ground": () => ({ zoom: 12, pitch: 60, sources: { s: dem(), p: { type: "geojson", data: points(1000) } }, terrain: { source: "s", exaggeration: 1 }, layer: { type: "symbol", source: "p", layout: { "text-field": "A", "text-font": ["Arial"], "text-size": 12, "symbol-height-offset": ["*", 500, ["get", "weight"]], "symbol-height-anchor": "ground" } } }),
  buildings: () => ({ zoom: 14, pitch: 60, source: { type: "geojson", data: buildings() }, layer: { type: "fill-extrusion", paint: { "fill-extrusion-height": ["get", "height"], "fill-extrusion-color": "#c96" } } }),
  "buildings with a pattern": () => ({ ...MAPS.buildings(), layer: { type: "fill-extrusion", paint: { "fill-extrusion-height": ["get", "height"], "fill-extrusion-pattern": "bricks" } } }),
  "buildings with rounded corners": () => ({ ...MAPS.buildings(), layer: { type: "fill-extrusion", paint: { "fill-extrusion-height": ["get", "height"], "fill-extrusion-color": "#c96" }, layout: { "fill-extrusion-rounded-corner-distance": 2 } } }),
  "one of 5000 areas after the other in another color": () => ({ zoom: 13, still: true, source: { type: "geojson", data: buildings() }, layer: { type: "fill", paint: { "fill-color": ["case", ["boolean", ["feature-state", "on"], false], "#f00", "#c96"] } } }),
};
const drawnOn = () => {
  const canvas = Object.assign(document.createElement("canvas"), { width: 1024, height: 1024 });
  const pen = canvas.getContext("2d");
  for (let i = 0; i < 4096; i++) { pen.fillStyle = `hsl(${i * 77 % 360}, 80%, 50%)`; pen.fillRect(i % 64 * 16, (i >> 6) * 16, 16, 16); }
  return canvas;
};
const placed = (coordinates, animate) => ({ zoom: 12, moves: animate, source: { type: "canvas", canvas: drawnOn(), animate: false, coordinates }, layer: { type: "raster" } });
Object.assign(MAPS, {
  "a picture on the map": () => placed([[-0.1, 0.1], [0.1, 0.08], [0.12, -0.1], [-0.08, -0.1]]),
  "a bent picture": () => placed([[-0.1, 0.1], [0.1, 0.08], [0.12, -0.1], [0.003, -0.003]]),
  "soft changes of 200 long lines": () => ({ zoom: 12, softly: { "line-width": [8, 2], "line-color": ["#00f", "#f00"] }, source: { type: "geojson", data: trails() }, layer: { type: "line", paint: { "line-width": 2, "line-color": "#f00" } } }),
  "a canvas that changes all the time": () => placed([[-0.1, 0.1], [0.1, 0.08], [0.12, -0.1], [-0.08, -0.1]], true),
});
export const names = () => Object.keys(MAPS);

export async function turn({ name, ours }) {
  const { zoom, pitch = 0, still, moves, softly, source, sources, layer, terrain, sky } = MAPS[name]();
  const container = document.body.appendChild(document.createElement("div"));
  container.style.cssText = "width: 800px; height: 600px";
  const style = { version: 8, sources: sources ?? { s: source }, terrain, ...(sky && { sky }), layers: [{ id: "back", type: "background", paint: { "background-color": "#eee" } }, { id: "it", source: "s", ...layer }] };
  const start = performance.now();
  const map = new (ours ? rhumb : maplibre).Map({ container, style, zoom, pitch, maxPitch: 85, center: [0, 0], fadeDuration: 0, interactive: false, attributionControl: false });
  const errors = [];
  map.on("error", ({ error }) => errors.push(error.message));
  await map.once("idle");
  const first = performance.now() - start;
  map.addImage("bricks", { width: 16, height: 16, data: Uint8Array.from({ length: 1024 }, (_, i) => (i % 4 === 3 ? 255 : (i >> 2) % 8 * 20 + 80)) });
  map.triggerRepaint();
  await map.once("idle");
  // The driver of the graphics card works on programs again after their first pictures, and one picture waits for that. This is not about it.
  for (let i = 0; i < 20; i++) { map.triggerRepaint(); await map.once("render"); }
  if (moves) map.getSource("s").play();
  const gl = map.getCanvas().getContext("webgl2");
  const one = new Uint8Array(4);
  const times = [];
  let before = 0; // what the change before the picture took
  // All that a library does for a picture is in here. Reading a pixel waits until the graphics card is done as well.
  const real = window.requestAnimationFrame;
  window.requestAnimationFrame = (run) => real.call(window, (now) => {
    const start = performance.now();
    run(now);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, one);
    times.push(performance.now() - start + before);
  });
  for (let i = 0; i < STEPS; i++) {
    const part = i / STEPS;
    if (still) {
      const start = performance.now();
      map.removeFeatureState({ source: "s", id: i * 7 }, "on");
      map.setFeatureState({ source: "s", id: i * 7 + 7 }, { on: true });
      before = performance.now() - start;
    }
    else if (softly) {
      if (i % 10 === 0) for (const [name, values] of Object.entries(softly)) map.setPaintProperty("it", name, values[i / 10 % 2]);
      map.triggerRepaint();
    }
    // Over new places, closer, and around.
    else map.jumpTo({ center: [0.06 * Math.sin(6.28 * part), 0.04 * part], zoom: zoom + 1.5 * Math.sin(3.14 * part), bearing: 90 * part });
    await new Promise((done) => real.call(window, done));
  }
  window.requestAnimationFrame = real;
  // How long it takes to find what is under the mouse.
  const taps = [];
  for (let i = 0; i < STEPS; i++) {
    const start = performance.now();
    map.queryRenderedFeatures([(i * 173) % 800, (i * 311) % 600]);
    taps.push(performance.now() - start);
  }
  const card = gl.getExtension("WEBGL_debug_renderer_info");
  const told = { times, taps, first, errors, card: card && gl.getParameter(card.UNMASKED_RENDERER_WEBGL) };
  map.remove();
  container.remove();
  return told;
}
