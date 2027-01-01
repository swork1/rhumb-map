import assert from "node:assert/strict";
import { after, test } from "node:test";
import { openBrowser } from "../tests/browser/open_browser.js";

const browser = await openBrowser({});
after(() => browser.close());

// Every function below runs in the page, so each has to bring all it needs.

test("words are drawn with the fonts of the device, in their color and with their halo", async () => {
  const seen = await browser.run(async ({ Map }) => {
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 100px; height: 100px";
    const map = new Map({ container, pixelRatio: 1, preserveDrawingBuffer: true, localFontFamily: "Arial", style: { version: 8, glyphs: "/never/{fontstack}/{range}.pbf",
      sources: { place: { type: "geojson", data: { type: "Point", coordinates: [0, 0] } } },
      layers: [{ id: "words", type: "symbol", source: "place", layout: { "text-field": "■", "text-size": 60, "text-allow-overlap": true }, paint: { "text-color": "#f00" } }] } });
    const errors = [];
    map.on("error", ({ error }) => errors.push(error.message));
    // How many pixels are red, and how many blue.
    const count = async () => {
      await map.once("idle");
      const gl = map.getCanvas().getContext("webgl2");
      const all = new Uint8Array(40000);
      gl.readPixels(0, 0, 100, 100, gl.RGBA, gl.UNSIGNED_BYTE, all);
      const colors = [0, 0];
      for (let i = 0; i < all.length; i += 4) for (const c of [0, 1]) if (all[i + 2 * c] > 250) colors[c]++;
      return colors;
    };
    const plain = await count();
    map.setPaintProperty("words", "text-halo-color", "#00f").setPaintProperty("words", "text-halo-width", 4);
    const halo = await count();
    map.setLayoutProperty("words", "text-field", "■■");
    const two = await count();
    map.remove();
    return { plain, halo, two, errors };
  });
  assert.deepEqual(seen.errors, []);
  assert.ok(seen.plain[0] > 300 && seen.plain[1] === 0, String(seen.plain));
  assert.ok(Math.abs(seen.halo[0] - seen.plain[0]) < 60 && seen.halo[1] > 100, String(seen.halo));
  assert.ok(seen.two[0] > 1.8 * seen.plain[0], String(seen.two));
});

test("scripts that cannot be drawn right yet are warned about once", async () => {
  const warned = await browser.run(async ({ Map }) => {
    const warned = [];
    const { warn } = console;
    console.warn = (text) => warned.push(text);
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 100px; height: 100px";
    const map = new Map({ container, style: { version: 8, sources: { place: { type: "geojson", data: { type: "Point", coordinates: [0, 0] } } },
      layers: [{ id: "words", type: "symbol", source: "place", layout: { "text-field": "ܣܘܪܝܝܐ", "text-allow-overlap": true } }] } });
    await map.once("idle");
    const quiet = [];
    console.warn = (text) => quiet.push(text);
    for (const text of ["سلام", "שלום", "भारत"]) {
      map.setLayoutProperty("words", "text-field", text);
      await map.once("idle");
    }
    map.remove();
    console.warn = warn;
    return { warned, quiet };
  });
  assert.equal(warned.warned.length, 1);
  assert.match(warned.warned[0], /^Rhumb Map: not supported yet: words in scripts such as Syriac/);
  assert.deepEqual(warned.quiet, []);
});

test("words that would touch others are left out, and come back when there is room", async () => {
  const seen = await browser.run(async ({ Map }) => {
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 200px; height: 100px";
    const place = (x, rank) => ({ type: "Feature", properties: { rank }, geometry: { type: "Point", coordinates: [x, 0] } });
    const map = new Map({ container, zoom: 2, center: [0, 0], pixelRatio: 1, preserveDrawingBuffer: true, localFontFamily: "Arial", style: { version: 8,
      sources: { places: { type: "geojson", data: { type: "FeatureCollection", features: [place(-2, 2), place(2, 1)] } } },
      layers: [{ id: "words", type: "symbol", source: "places", layout: { "text-field": "■", "text-size": 40, "symbol-sort-key": ["get", "rank"] },
        paint: { "text-color": ["match", ["get", "rank"], 1, "#f00", "#00f"] } }] } });
    // Whether anything is red, and blue.
    const colors = async () => {
      await map.once("idle");
      const gl = map.getCanvas().getContext("webgl2");
      const all = new Uint8Array(80000);
      gl.readPixels(0, 0, 200, 100, gl.RGBA, gl.UNSIGNED_BYTE, all);
      const found = [false, false];
      for (let i = 0; i < all.length; i += 4) for (const c of [0, 1]) if (all[i + 2 * c] > 250) found[c] = true;
      return found.join();
    };
    const all = [await colors()];
    map.setZoom(4);
    all.push(await colors());
    map.setZoom(2);
    all.push(await colors());
    map.setLayoutProperty("words", "text-allow-overlap", true);
    all.push(await colors());
    map.remove();
    return all;
  });
  assert.deepEqual(seen, ["true,false", "true,true", "true,false", "true,true"]);
});

test("words come slowly, and the map is idle when they are all there", async () => {
  const seen = await browser.run(async ({ Map }) => {
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 100px; height: 100px";
    const map = new Map({ container, pixelRatio: 1, preserveDrawingBuffer: true, localFontFamily: "Arial", fadeDuration: 200, style: { version: 8,
      sources: { place: { type: "geojson", data: { type: "Point", coordinates: [0, 0] } } },
      layers: [{ id: "words", type: "symbol", source: "place", layout: { "text-field": "■", "text-size": 60 }, paint: { "text-color": "#f00" } }] } });
    const strengths = [];
    map.on("render", () => {
      const gl = map.getCanvas().getContext("webgl2");
      const all = new Uint8Array(40000);
      gl.readPixels(0, 0, 100, 100, gl.RGBA, gl.UNSIGNED_BYTE, all);
      strengths.push(all.reduce((most, n) => Math.max(most, n), 0));
    });
    await map.once("idle");
    map.remove();
    return strengths;
  });
  assert.equal(seen[0], 0);
  assert.equal(seen.at(-1), 255);
  assert.ok(seen.every((n, i) => i === 0 || n >= seen[i - 1]), String(seen));
  assert.ok(seen.some((n) => n > 0 && n < 255), String(seen));
});

test("a file of letters that is missing is warned about, and the letters are drawn locally", async () => {
  const seen = await browser.run(async ({ Map }) => {
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 100px; height: 100px";
    const map = new Map({ container, pixelRatio: 1, preserveDrawingBuffer: true, style: { version: 8, glyphs: "/missing/{fontstack}/{range}.pbf",
      sources: { place: { type: "geojson", data: { type: "Point", coordinates: [0, 0] } } },
      layers: [{ id: "words", type: "symbol", source: "place", layout: { "text-field": "A", "text-size": 60, "text-allow-overlap": true }, paint: { "text-color": "#f00" } }] } });
    const errors = [], warnings = [];
    const { warn } = console;
    console.warn = (text) => warnings.push(text);
    map.on("error", ({ error }) => errors.push(error.message));
    await map.once("idle");
    const gl = map.getCanvas().getContext("webgl2");
    const all = new Uint8Array(40000);
    gl.readPixels(0, 0, 100, 100, gl.RGBA, gl.UNSIGNED_BYTE, all);
    let red = 0;
    for (let i = 0; i < all.length; i += 4) if (all[i] > 250 && all[i + 2] < 20) red++;
    console.warn = warn;
    map.remove();
    return { errors, warnings, red };
  });
  assert.deepEqual(seen.errors, []);
  assert.equal(seen.warnings.length, 1);
  assert.match(seen.warnings[0], /^Rhumb Map: a file of letters/);
  assert.ok(seen.red > 100, String(seen.red));
});
