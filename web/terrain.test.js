import assert from "node:assert/strict";
import { after, test } from "node:test";
import { openBrowser } from "../tests/browser/open_browser.js";

const browser = await openBrowser();
after(() => browser.close());

test("a page can ask how high the ground is", async () => {
  const seen = await browser.run(async ({ Map }) => {
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 64px; height: 64px";
    // 1000.5 meters in the encoding of Mapbox, everywhere.
    const picture = document.createElement("canvas");
    picture.width = picture.height = 4;
    const drawing = picture.getContext("2d");
    drawing.fillStyle = `rgb(1, ${134 + 39}, ${160 + 21})`;
    drawing.fillRect(0, 0, 4, 4);
    const map = new Map({ container, attributionControl: false, zoom: 1, style: { version: 8, layers: [],
      sources: { heights: { type: "raster-dem", tiles: [picture.toDataURL()], maxzoom: 0 } } } });
    await map.once("load");
    const flat = [map.getTerrain(), map.queryTerrainElevation([10, 20])];
    map.setTerrain({ source: "heights", exaggeration: 2 });
    await map.once("idle");
    const high = [map.getTerrain(), map.queryTerrainElevation([10, 20]), map.queryTerrainElevation([10, 20], { exaggerated: false })];
    const errors = [];
    map.on("error", ({ error }) => errors.push(error.message));
    map.removeSource("heights");
    map.setTerrain();
    map.removeSource("heights");
    const end = map.queryTerrainElevation([10, 20]);
    map.remove();
    return { flat, high, end, errors };
  });
  assert.deepEqual(seen.flat, [null, null]);
  assert.deepEqual(seen.high[0], { source: "heights", exaggeration: 2 });
  assert.ok(Math.abs(seen.high[1] - 2001) < 0.01 && Math.abs(seen.high[2] - 1000.5) < 0.01, `${seen.high}`);
  assert.equal(seen.end, null);
  assert.deepEqual(seen.errors, ['removeSource: source "heights" is used by the terrain']);
});

test("the map lies on the hills", async () => {
  const seen = await browser.run(async ({ Map }) => {
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 64px; height: 64px";
    // The north is about 3000 meters high, and the south is at the sea.
    const picture = document.createElement("canvas");
    picture.width = picture.height = 64;
    const drawing = picture.getContext("2d");
    for (const [color, from] of [["rgb(2, 0, 0)", 0], ["rgb(1, 134, 160)", 32]]) {
      drawing.fillStyle = color;
      drawing.fillRect(0, from, 64, 32);
    }
    const map = new Map({ container, attributionControl: false, interactive: false, preserveDrawingBuffer: true, zoom: 5, center: [0, -4], maxPitch: 85, pitch: 80,
      style: { version: 8, layers: [{ id: "b", type: "background", paint: { "background-color": "#00f" } }],
        sources: { heights: { type: "raster-dem", tiles: [picture.toDataURL()], maxzoom: 0 } } } });
    const at = (y) => {
      const gl = map.getCanvas().getContext("webgl2");
      const color = new Uint8Array(4);
      gl.readPixels(32, 63 - y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, color);
      return [...color];
    };
    const errors = [];
    map.on("error", ({ error }) => errors.push(error.message));
    await map.once("load");
    map.setTerrain({ source: "heights", exaggeration: 0 });
    await map.once("idle");
    const flat = [at(2), at(40)];
    map.setTerrain({ source: "heights", exaggeration: 100 });
    await map.once("idle");
    const hilly = [at(2), at(40)];
    map.setTerrain();
    await map.once("idle");
    map.remove();
    return { flat, hilly, errors };
  });
  assert.deepEqual(seen.errors, []);
  assert.deepEqual(seen.flat, [[0, 0, 0, 0], [0, 0, 255, 255]]);
  assert.deepEqual(seen.hilly, [[0, 0, 255, 255], [0, 0, 255, 255]]);
});

test("icons and circles stand on the hills, and hide behind them", async () => {
  const seen = await browser.run(async ({ Map }) => {
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 64px; height: 64px";
    // A wall of about 3000 meters from west to east, up to 11 degrees north of the equator.
    const picture = document.createElement("canvas");
    picture.width = picture.height = 64;
    const drawing = picture.getContext("2d");
    for (const [color, from, high] of [["rgb(1, 134, 160)", 0, 64], ["rgb(2, 0, 0)", 30, 2]]) {
      drawing.fillStyle = color;
      drawing.fillRect(0, from, 64, high);
    }
    const point = (...coordinates) => ({ type: "Point", coordinates });
    const map = new Map({ container, attributionControl: false, interactive: false, preserveDrawingBuffer: true, fadeDuration: 0, zoom: 2, center: [0, -4], pitch: 60,
      style: { version: 8, sources: { heights: { type: "raster-dem", tiles: [picture.toDataURL()], maxzoom: 0 }, icon: { type: "geojson", data: point(-4, 5.6) }, circle: { type: "geojson", data: point(4, 5.6) } },
        layers: [{ id: "c", type: "circle", source: "circle", paint: { "circle-color": "#0f0", "circle-radius": 4 } },
          { id: "i", type: "symbol", source: "icon", layout: { "icon-image": "red" } }] } });
    map.addImage("red", { width: 8, height: 8, data: new Uint8Array(256).map((_, i) => i % 4 === 0 || i % 4 === 3 ? 255 : 0) });
    // The middle of what has only this color, from the top.
    const row = (channel) => {
      const gl = map.getCanvas().getContext("webgl2");
      const all = new Uint8Array(64 * 64 * 4);
      gl.readPixels(0, 0, 64, 64, gl.RGBA, gl.UNSIGNED_BYTE, all);
      const rows = [];
      for (let i = 0; i < 64 * 64; i++) if (all[4 * i + channel] > 200 && all[4 * i + 1 - channel] < 50) rows.push(63 - Math.floor(i / 64));
      return rows.length ? rows.reduce((sum, one) => sum + one) / rows.length : null;
    };
    const errors = [];
    map.on("error", ({ error }) => errors.push(error.message));
    await map.once("load");
    const rows = [[row(0), row(1)]];
    const look = async (terrain) => {
      map.setTerrain(terrain);
      await map.once("idle");
      rows.push([row(0), row(1)]);
    };
    await look({ source: "heights", exaggeration: 100 });
    map.jumpTo({ center: [0, 17] });
    map.getSource("icon").setData(point(-4, 20));
    map.getSource("circle").setData(point(4, 20));
    await look({ source: "heights", exaggeration: 250 });
    await look();
    map.remove();
    return { rows, errors };
  });
  assert.deepEqual(seen.errors, []);
  const [flat, hilly, behind, without] = seen.rows;
  const said = JSON.stringify(seen.rows);
  for (const i of [0, 1]) assert.ok(flat[i] !== null && hilly[i] < flat[i] - 3 && behind[i] === null && without[i] !== null, said);
  assert.ok(Math.abs(hilly[0] - hilly[1]) < 1, said);
});

test("a fill moved on the viewport stays on the screen when the map is turned on 3D ground", async () => {
  const seen = await browser.run(async ({ Map }) => {
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 128px; height: 128px";
    const picture = document.createElement("canvas");
    picture.width = picture.height = 4;
    const drawing = picture.getContext("2d");
    drawing.fillStyle = "rgb(1, 134, 160)";
    drawing.fillRect(0, 0, 4, 4);
    const area = { type: "Polygon", coordinates: [[[0, 0], [0, 20], [20, 20], [20, 0], [0, 0]]] };
    const map = new Map({ container, attributionControl: false, interactive: false, preserveDrawingBuffer: true, fadeDuration: 0, zoom: 1, center: [10, 10], bearing: 90,
      style: { version: 8, sources: { heights: { type: "raster-dem", tiles: [picture.toDataURL()], maxzoom: 0 }, areas: { type: "geojson", data: area } },
        layers: [{ id: "b", type: "background", paint: { "background-color": "white" } },
          { id: "a", type: "fill", source: "areas", paint: { "fill-color": "#f00", "fill-translate": [30, 0], "fill-translate-anchor": "viewport" } }] } });
    const errors = [];
    map.on("error", ({ error }) => errors.push(error.message));
    await map.once("load");
    map.setTerrain({ source: "heights", exaggeration: 0 });
    await map.once("idle");
    const gl = map.getCanvas().getContext("webgl2");
    const all = new Uint8Array(128 * 128 * 4);
    gl.readPixels(0, 0, 128, 128, gl.RGBA, gl.UNSIGNED_BYTE, all);
    let [sumX, sumY, count] = [0, 0, 0];
    for (let i = 0; i < 128 * 128; i++) if (all[4 * i] > 200 && all[4 * i + 1] < 50) {
      sumX += i % 128;
      sumY += 127 - Math.floor(i / 128);
      count++;
    }
    map.remove();
    return { x: sumX / count, y: sumY / count, count, errors };
  });
  assert.deepEqual(seen.errors, []);
  assert.ok(seen.count > 100, `${seen.count}`);
  assert.ok(seen.x > 70, `moved right ${seen.x}`);
  assert.ok(Math.abs(seen.y - 64) < 12, `stayed level ${seen.y}`);
});
