import assert from "node:assert/strict";
import { after, test } from "node:test";
import { openBrowser } from "../tests/browser/open_browser.js";
import { splitWords } from "../web/letters.js";

const browser = await openBrowser({});
after(() => browser.close());

// Every function below runs in the page, so each has to bring all it needs.

test("clusters of complex scripts are drawn whole, and a wide word is not cut off", async () => {
  const seen = await browser.run(async ({ Map }) => {
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 700px; height: 140px";
    const warnings = [];
    const { warn } = console;
    console.warn = (text) => warnings.push(text);
    const map = new Map({ container, pixelRatio: 1, preserveDrawingBuffer: true, style: { version: 8,
      sources: { place: { type: "geojson", data: { type: "Point", coordinates: [0, 0] } } },
      layers: [{ id: "words", type: "symbol", source: "place", layout: { "text-field": "भारत", "text-size": 40, "text-allow-overlap": true }, paint: { "text-color": "#f00" } }] } });
    const errors = [];
    map.on("error", ({ error }) => errors.push(error.message));
    // How many pixels are red, and how far they reach from left to right.
    const look = async () => {
      await map.once("idle");
      const gl = map.getCanvas().getContext("webgl2");
      const all = new Uint8Array(700 * 140 * 4);
      gl.readPixels(0, 0, 700, 140, gl.RGBA, gl.UNSIGNED_BYTE, all);
      let red = 0, left = 700, right = -1;
      for (let y = 0; y < 140; y++) for (let x = 0; x < 700; x++) {
        const i = (y * 700 + x) * 4;
        if (all[i] > 250 && all[i + 1] < 40 && all[i + 2] < 40) { red++; left = Math.min(left, x); right = Math.max(right, x); }
      }
      return { red, span: right - left + 1 };
    };
    const bharat = await look();
    map.setLayoutProperty("words", "text-field", "दिल्ली Delhi");
    const delhi = await look();
    map.setLayoutProperty("words", "text-field", "भारत".repeat(8));
    const wide = await look();
    map.remove();
    console.warn = warn;
    return { bharat, delhi, wide, warnings, errors };
  });
  assert.deepEqual(seen.errors, []);
  assert.deepEqual(seen.warnings, []);
  assert.ok(seen.bharat.red > 100, JSON.stringify(seen.bharat));
  assert.ok(seen.delhi.red > seen.bharat.red, JSON.stringify(seen.delhi));
  assert.ok(seen.wide.red > 400, JSON.stringify(seen.wide));
  // The old 256 pixel drawing would stop at about 210 pixels here.
  assert.ok(seen.wide.span > 300, JSON.stringify(seen.wide));
});

test("scripts without spaces get zero-width breaks between their words, keeping stacked letters together", () => {
  assert.ok(splitWords("ราชอาณาจักรไทยเป็นประเทศ").includes("ไทย\u200Bเป็น\u200Bประเทศ"));
  assert.equal(splitWords("ဘင်္ဂလားဒေ့ရှ်").includes("\u1039\u200B"), false);
  assert.ok(splitWords("ဘင်္ဂလားဒေ့ရှ်").includes("င်္ဂ"));
  assert.equal(splitWords(""), "");
});
