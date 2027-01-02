import assert from "node:assert/strict";
import { after, test } from "node:test";
import { openBrowser } from "../tests/browser/open_browser.js";

// 1x1 solid colors for the raster tile and the placed picture.
const RED = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
const BLUE = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPj/HwADBwIAMCbHYQAAAABJRU5ErkJggg==", "base64");
const browser = await openBrowser({ files: { "/red.png": RED, "/tiles/0/0/0.png": BLUE } });
after(() => browser.close());

/** Runs in the page: makes a map of this size with this style, waits until it is still, and reads pixels at places on it. */
async function look({ Map }, { width, height, style, center, zoom, samples }) {
  const container = document.body.appendChild(document.createElement("div"));
  container.style.cssText = `width: ${width}px; height: ${height}px`;
  const map = new Map({ container, style, center, zoom, pixelRatio: 1, fadeDuration: 0, attributionControl: false, preserveDrawingBuffer: true });
  const errors = [];
  const warnings = [];
  const seen = [];
  const { warn } = console;
  console.warn = (text) => warnings.push(text);
  map.on("error", ({ error }) => errors.push(error.message));
  try {
    await map.once("idle");
    const gl = map.getCanvas().getContext("webgl2");
    const read = (x, y) => {
      const one = new Uint8Array(4);
      gl.readPixels(Math.round(x), map.getCanvas().height - 1 - Math.round(y), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, one);
      return [...one];
    };
    for (const [what, place] of samples) {
      if (what === "pixel") seen.push(read(place[0], place[1]));
      else {
        const at = map.project(place);
        seen.push([Math.round(at.x), Math.round(at.y), ...read(at.x, at.y)]);
      }
    }
    seen.push(map.isPointOnSurface([Math.round(width / 2), Math.round(height / 2)]), map.isPointOnSurface([2, 2]));
  } finally {
    console.warn = warn;
    map.remove();
  }
  return { seen, errors, warnings };
}

test("a globe background covers the planet, with areas, lines and a heatmap bent onto it", async () => {
  const corner = await browser.run(look, {
    width: 256, height: 256, center: [0, 0], zoom: 0,
    style: { version: 8, projection: { type: "globe" }, sources: {}, layers: [
      { id: "back", type: "background", paint: { "background-color": "#fff" } },
    ] },
    samples: [["pixel", [128, 128]], ["pixel", [2, 2]]],
  });
  assert.deepEqual(corner.errors, []);
  assert.deepEqual(corner.warnings, []);
  assert.deepEqual(corner.seen, [[255, 255, 255, 255], [0, 0, 0, 0], true, false]);

  const style = {
    version: 8, projection: { type: "globe" },
    sources: {
      area: { type: "geojson", data: { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [[[-15, -15], [15, -15], [15, 15], [-15, 15], [-15, -15]]] } } },
      road: { type: "geojson", data: { type: "LineString", coordinates: [[-70, 0], [70, 0]] } },
      dots: { type: "geojson", data: { type: "Feature", properties: {}, geometry: { type: "Point", coordinates: [0, 12] } } },
    },
    layers: [
      { id: "back", type: "background", paint: { "background-color": "#fff" } },
      { id: "area", type: "fill", source: "area", paint: { "fill-color": "#ff0000" } },
      { id: "road", type: "line", source: "road", paint: { "line-color": "#0000ff", "line-width": 8 } },
      { id: "heat", type: "heatmap", source: "dots", paint: { "heatmap-radius": 26, "heatmap-color": ["interpolate", ["linear"], ["heatmap-density"], 0, "rgba(0,255,0,0)", 1, "rgba(0,255,0,1)"] } },
    ],
  };
  const seen = await browser.run(look, {
    width: 256, height: 256, center: [0, 0], zoom: 2, style,
    samples: [["place", [0, 0]], ["place", [0, 12]], ["place", [10, 5]], ["place", [0, 20]], ["place", [20, 5]], ["pixel", [2, 2]]],
  });
  assert.deepEqual(seen.errors, []);
  assert.deepEqual(seen.warnings, []);
  const [line, heat, area, outside, edge, back] = seen.seen;
  assert.ok(line[4] > 200 && line[2] < 30 && line[5] > 200, `line ${line}`);
  assert.ok(heat[3] > 60 && heat[2] < 220, `heat ${heat}`);
  assert.ok(area[2] > 200 && area[3] < 30 && area[5] > 200, `area ${area}`);
  assert.deepEqual(outside.slice(2), [255, 255, 255, 255]);
  assert.deepEqual(edge.slice(2), [255, 255, 255, 255]);
  assert.deepEqual(back, [255, 255, 255, 255]);
  assert.deepEqual(seen.seen.slice(6), [true, true]);
});

test("a raster tile fills the disk of the globe, and a placed picture curves over it", async () => {
  const raster = await browser.run(look, {
    width: 256, height: 256, center: [0, 0], zoom: 0,
    style: { version: 8, projection: { type: "globe" }, sources: {
      r: { type: "raster", tiles: ["/tiles/{z}/{x}/{y}.png"], maxzoom: 0 },
    }, layers: [{ id: "sat", type: "raster", source: "r", paint: { "raster-fade-duration": 0 } }] },
    samples: [["pixel", [128, 128]], ["pixel", [2, 2]]],
  });
  assert.deepEqual(raster.errors, []);
  assert.ok(raster.seen[0][2] > 240 && raster.seen[0][0] < 15 && raster.seen[0][3] > 240, `raster ${raster.seen[0]}`);
  assert.deepEqual(raster.seen[1], [0, 0, 0, 0]);

  const placed = await browser.run(look, {
    width: 256, height: 256, center: [0, 0], zoom: 2,
    style: { version: 8, projection: { type: "globe" }, sources: {
      p: { type: "image", url: "/red.png", coordinates: [[-15, 15], [15, 15], [15, -15], [-15, -15]] },
    }, layers: [
      { id: "back", type: "background", paint: { "background-color": "#fff" } },
      { id: "p", type: "raster", source: "p", paint: { "raster-fade-duration": 0 } },
    ] },
    samples: [["place", [0, 0]], ["place", [10, 8]], ["place", [0, 18]], ["place", [19, 0]]],
  });
  assert.deepEqual(placed.errors, []);
  const [middle, inner, above, right] = placed.seen;
  assert.ok(middle[2] > 240 && middle[3] > 100 && middle[3] < 160 && middle[5] > 240, `middle ${middle}`);
  assert.ok(inner[2] > 240 && inner[3] > 100 && inner[3] < 160 && inner[5] > 240, `inner ${inner}`);
  assert.deepEqual(above.slice(2), [255, 255, 255, 255]);
  assert.deepEqual(right.slice(2), [255, 255, 255, 255]);
});

test("a globe projects and unprojects, and drag, wheel and turn move around it", async () => {
  const got = await browser.run(async ({ Map }) => {
    const held = new Set();
    Element.prototype.setPointerCapture = (id) => held.add(id);
    Element.prototype.hasPointerCapture = (id) => held.has(id);
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 400px; height: 300px";
    const style = { version: 8, projection: { type: "globe" }, sources: {}, layers: [{ id: "back", type: "background", paint: { "background-color": "#fff" } }] };
    const map = new Map({ container, style, center: [10, 20], zoom: 4, pixelRatio: 1, attributionControl: false, preserveDrawingBuffer: true });
    await map.once("idle");
    const frame = () => new Promise(requestAnimationFrame);
    const canvas = map.getCanvas();
    const pointer = (type, x, y, more = {}) => canvas.dispatchEvent(new PointerEvent(type, { pointerId: 1, pointerType: "mouse", clientX: x, clientY: y, bubbles: true, ...more }));
    const middle = map.project([10, 20]);
    const place = [15, 22];
    const at = map.project(place);
    const back = map.unproject([at.x, at.y]);
    const otherContainer = document.body.appendChild(document.createElement("div"));
    otherContainer.style.cssText = "width: 256px; height: 256px";
    const other = new Map({ container: otherContainer, style, center: [0, 0], zoom: 0, pixelRatio: 1, attributionControl: false, preserveDrawingBuffer: true });
    await other.once("idle");
    const corner = [other.isPointOnSurface([128, 128]), other.isPointOnSurface([2, 2]), other.unproject([128, 128]).toArray()];
    other.remove();

    pointer("pointerdown", 200, 150);
    pointer("pointermove", 210, 150);
    pointer("pointermove", 260, 150);
    await frame();
    const dragged = [map.getCenter().lng, map.getCenter().lat, map.getZoom()];
    pointer("pointerup", 260, 150);
    map.stop();
    await frame();

    map.jumpTo({ center: [10, 20], zoom: 4, bearing: 0 });
    await frame();
    canvas.dispatchEvent(new WheelEvent("wheel", { clientX: 200, clientY: 150, deltaY: -300, bubbles: true, cancelable: true }));
    await frame();
    while (map.isMoving()) await frame();
    const zoomed = { lng: map.getCenter().lng, lat: map.getCenter().lat, zoom: map.getZoom() };

    map.jumpTo({ center: [10, 20], zoom: 4, bearing: 0 });
    await frame();
    pointer("pointerdown", 200, 150, { button: 2 });
    pointer("pointermove", 220, 150, { button: 2 });
    pointer("pointermove", 260, 150, { button: 2 });
    await frame();
    const bearing = map.getBearing();
    pointer("pointerup", 260, 150, { button: 2 });
    map.stop();
    const errors = [];
    map.on("error", ({ error }) => errors.push(error.message));
    map.remove();
    return {
      middle: [middle.x, middle.y], at: [at.x, at.y], back: back.toArray(), corner,
      dragged, zoomed, bearing, errors,
    };
  });
  assert.deepEqual(got.errors, []);
  assert.ok(Math.abs(got.middle[0] - 200) < 1e-6 && Math.abs(got.middle[1] - 150) < 1e-6, `${got.middle}`);
  assert.ok(got.at[0] > 250 && got.at[1] < 130, `place at ${got.at}`);
  assert.ok(Math.abs(got.back[0] - 15) < 1e-4 && Math.abs(got.back[1] - 22) < 1e-4, `${got.back}`);
  assert.ok(got.corner[0] && !got.corner[1]);
  assert.ok(Math.abs(got.corner[2][0]) < 1e-6 && Math.abs(got.corner[2][1]) < 1e-6, `${got.corner[2]}`);
  assert.ok(got.dragged[0] < 9.9 && got.dragged[2] === 4, `dragged ${got.dragged}`);
  assert.ok(Math.abs(got.zoomed.zoom - 5) < 1e-6 && Math.abs(got.zoomed.lng - 10) < 1e-5 && Math.abs(got.zoomed.lat - 20) < 1e-5, `${got.zoomed}`);
  assert.ok(Math.abs(got.bearing) > 1, `bearing ${got.bearing}`);
});

test("a globe warns once about what it cannot draw yet, and takes that back", async () => {
  const seen = await browser.run(async ({ Map }) => {
    const warnings = [];
    const { warn } = console;
    console.warn = (...args) => warnings.push(args.join(" "));
    try {
      const container = document.body.appendChild(document.createElement("div"));
      container.style.cssText = "width: 64px; height: 64px";
      const point = { type: "Feature", properties: {}, geometry: { type: "Point", coordinates: [0, 0] } };
      const style = { version: 8, projection: { type: "globe" }, sources: { dots: { type: "geojson", data: point } }, layers: [
        { id: "back", type: "background", paint: { "background-color": "#fff" } },
        { id: "dots", type: "circle", source: "dots", paint: { "circle-radius": 8 } },
      ] };
      const map = new Map({ container, style, center: [0, 0], zoom: 0, pixelRatio: 1, attributionControl: false, preserveDrawingBuffer: true });
      const errors = [];
      map.on("error", ({ error }) => errors.push(error.message));
      await map.once("idle");
      const first = warnings.slice();
      const projection = map.getProjection();
      map.setProjection("mercator");
      await map.once("idle");
      const flat = warnings.slice();
      map.setProjection("globe");
      await map.once("idle");
      const again = warnings.slice();
      map.remove();
      return { first, flat, again, projection, errors };
    } finally {
      console.warn = warn;
    }
  });
  assert.deepEqual(seen.errors, []);
  assert.deepEqual(seen.projection, { name: "globe", type: "globe" });
  assert.deepEqual(seen.first, ["Rhumb Map: not supported yet: projection"]);
  assert.equal(seen.flat.length, seen.first.length);
  assert.equal(seen.again.length, seen.first.length + 1);
});
