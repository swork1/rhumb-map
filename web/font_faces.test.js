import assert from "node:assert/strict";
import { after, test } from "node:test";
import { openBrowser } from "../tests/browser/open_browser.js";

const browser = await openBrowser({ files: { "/font.woff2": "font" } });
after(() => browser.close());

test("a font face is chosen by its unicode range, and a missing one is warned about once before the letters are drawn locally", async () => {
  const seen = await browser.run(async ({ Map }) => {
    const fetched = [];
    const realFetch = window.fetch;
    window.fetch = (url, ...rest) => { fetched.push(String(url)); return realFetch(url, ...rest); };
    const warnings = [];
    const { warn } = console;
    console.warn = (text) => warnings.push(text);
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 160px; height: 100px";
    const map = new Map({ container, pixelRatio: 1, preserveDrawingBuffer: true, style: { version: 8,
      "font-faces": { Text: [
        { url: "/missing/upper.woff2", "unicode-range": ["U+0041-005A"] },
        { url: "/missing/lower.woff2", "unicode-range": ["U+0061-007A"] },
      ] },
      sources: { place: { type: "geojson", data: { type: "Point", coordinates: [0, 0] } } },
      layers: [{ id: "words", type: "symbol", source: "place", layout: { "text-field": "AB", "text-font": ["Text"], "text-size": 60, "text-allow-overlap": true }, paint: { "text-color": "#f00" } }] } });
    const errors = [];
    map.on("error", ({ error }) => errors.push(error.message));
    const count = async () => {
      await map.once("idle");
      const gl = map.getCanvas().getContext("webgl2");
      const all = new Uint8Array(64000);
      gl.readPixels(0, 0, 160, 100, gl.RGBA, gl.UNSIGNED_BYTE, all);
      let red = 0;
      for (let i = 0; i < all.length; i += 4) if (all[i] > 250 && all[i + 2] < 20) red++;
      return red;
    };
    const upper = await count();
    const afterUpper = [warnings.slice(), fetched.slice()];
    map.setLayoutProperty("words", "text-field", "a");
    const lower = await count();
    const afterLower = [warnings.slice(), fetched.slice()];
    map.setLayoutProperty("words", "text-field", "AB");
    const again = await count();
    console.warn = warn;
    window.fetch = realFetch;
    map.remove();
    return { upper, lower, again, afterUpper, afterLower, warnings, fetched, errors };
  });
  assert.deepEqual(seen.errors, []);
  assert.ok(seen.upper > 100 && seen.lower > 50 && seen.again > 100, JSON.stringify(seen));
  assert.deepEqual(seen.afterUpper[1], ["/missing/upper.woff2"]);
  assert.equal(seen.afterUpper[0].length, 1);
  assert.match(seen.afterUpper[0][0], /^Rhumb Map: a font face: the server answered 404\. Its letters are drawn with other fonts$/);
  assert.deepEqual(seen.afterLower[1], ["/missing/upper.woff2", "/missing/lower.woff2"]);
  assert.equal(seen.afterLower[0].length, 2);
  assert.equal(seen.warnings.length, 2);
});

test("font faces are removed on style change and removal, and one still loading is not added after a style change", async () => {
  const seen = await browser.run(async ({ Map }) => {
    const active = new Set();
    const deleted = [];
    const realAdd = document.fonts.add;
    const realDelete = document.fonts.delete;
    document.fonts.add = (face) => { active.add(face); return document.fonts; };
    document.fonts.delete = (face) => { active.delete(face); deleted.push(face); return true; };
    const RealFace = window.FontFace;
    const loads = [];
    let hold = true;
    let release;
    const waiting = new Promise((resolve) => { release = resolve; });
    window.FontFace = class {
      constructor(family, source, description) { this.family = family; this.source = source; this.description = description; loads.push(this); }
      load() { return hold ? waiting.then(() => this) : Promise.resolve(this); }
    };
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 160px; height: 100px";
    const style = (withFont) => ({ version: 8, ...(withFont ? { "font-faces": { Text: "/font.woff2" } } : {}),
      sources: { place: { type: "geojson", data: { type: "Point", coordinates: [0, 0] } } },
      layers: [{ id: "words", type: "symbol", source: "place", layout: { "text-field": "A", "text-font": ["Text"], "text-size": 40, "text-allow-overlap": true } }] });
    const map = new Map({ container, pixelRatio: 1, preserveDrawingBuffer: true, style: style(true) });
    const idle = () => new Promise((resolve) => map.once("idle", resolve));
    const state = () => ({ created: loads.length, active: active.size, deleted: deleted.length });
    try {
      while (loads.length === 0) await new Promise((resolve) => setTimeout(resolve, 10));
      let settled = idle();
      map.setStyle(style(false));
      release();
      await settled;
      const pending = state();
      hold = false;
      settled = idle();
      map.setStyle(style(true));
      await settled;
      const loaded = state();
      settled = idle();
      map.setStyle(style(false));
      await settled;
      const restyled = state();
      settled = idle();
      map.setStyle(style(true));
      await settled;
      const again = state();
      map.remove();
      const removed = state();
      return { pending, loaded, restyled, again, removed };
    } finally {
      map.remove();
      document.fonts.add = realAdd;
      document.fonts.delete = realDelete;
      window.FontFace = RealFace;
    }
  });
  assert.deepEqual(seen.pending, { created: 1, active: 0, deleted: 0 });
  assert.deepEqual(seen.loaded, { created: 2, active: 1, deleted: 0 });
  assert.deepEqual(seen.restyled, { created: 2, active: 0, deleted: 1 });
  assert.deepEqual(seen.again, { created: 3, active: 1, deleted: 1 });
  assert.deepEqual(seen.removed, { created: 3, active: 0, deleted: 2 });
});
