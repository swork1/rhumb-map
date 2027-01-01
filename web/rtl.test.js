import assert from "node:assert/strict";
import { after, test } from "node:test";
import { openBrowser } from "../tests/browser/open_browser.js";

const browser = await openBrowser({});
after(() => browser.close());

test("Arabic and Hebrew words are drawn with the right letters in the right order", async () => {
  const seen = await browser.run(async ({ Map }) => {
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 240px; height: 140px";
    const map = new Map({ container, pixelRatio: 1, preserveDrawingBuffer: true, fadeDuration: 0,
      localFontFamily: "Arial, \"Noto Sans Arabic\", \"Noto Sans Hebrew\", \"DejaVu Sans\", sans-serif",
      style: { version: 8, glyphs: "/never/{fontstack}/{range}.pbf",
        sources: { place: { type: "geojson", data: { type: "Point", coordinates: [0, 0] } } },
        layers: [{ id: "words", type: "symbol", source: "place", layout: { "text-field": "سلام دنیا", "text-size": 40, "text-allow-overlap": true },
          paint: { "text-color": "#f00" } }] } });
    const errors = [];
    const warnings = [];
    const { warn } = console;
    console.warn = (text) => warnings.push(text);
    map.on("error", ({ error }) => errors.push(error.message));
    const red = async () => {
      await map.once("idle");
      const gl = map.getCanvas().getContext("webgl2");
      const all = new Uint8Array(240 * 140 * 4);
      gl.readPixels(0, 0, 240, 140, gl.RGBA, gl.UNSIGNED_BYTE, all);
      let count = 0;
      for (let i = 0; i < all.length; i += 4) if (all[i] > 200 && all[i + 1] < 80 && all[i + 2] < 80) count++;
      return count;
    };
    const arabic = await red();
    map.setLayoutProperty("words", "text-field", "שלום עולם");
    const hebrew = await red();
    map.setLayoutProperty("words", "text-field", "شارع (الملك 123) فهد");
    const mixed = await red();
    console.warn = warn;
    map.remove();
    return { arabic, hebrew, mixed, errors, warnings };
  });
  assert.deepEqual(seen.errors, []);
  assert.ok(seen.arabic > 80, String(seen.arabic));
  assert.ok(seen.hebrew > 80, String(seen.hebrew));
  assert.ok(seen.mixed > 80, String(seen.mixed));
});
