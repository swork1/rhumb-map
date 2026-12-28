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
      layers: [{ id: "words", type: "symbol", source: "place", layout: { "text-field": "سلام", "text-allow-overlap": true } }] } });
    await map.once("idle");
    map.remove();
    console.warn = warn;
    return warned;
  });
  assert.equal(warned.length, 1);
  assert.match(warned[0], /^Rhumb Map: not supported yet: words in Arabic/);
});
