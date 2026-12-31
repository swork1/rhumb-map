import assert from "node:assert/strict";
import { after, test } from "node:test";
import { openBrowser } from "../tests/browser/open_browser.js";

const browser = await openBrowser({});
after(() => browser.close());

test("collator, resolved-locale and distance work in a style", async () => {
  const seen = await browser.run(async ({ Map }) => {
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 64px; height: 64px";
    const style = { version: 8, sources: { s: { type: "geojson", data: { type: "Feature", properties: {}, geometry: { type: "Point", coordinates: [0, 0] } } } },
      layers: [{ id: "c", type: "circle", source: "s", paint: { "circle-radius": 20, "circle-color": "#00f" } }] };
    const map = new Map({ container, style, center: [0, 0], zoom: 0, pixelRatio: 1, preserveDrawingBuffer: true, fadeDuration: 0, interactive: false, attributionControl: false });
    const gl = map.getCanvas().getContext("webgl2");
    const color = async () => {
      await map.once("idle");
      const p = new Uint8Array(4);
      gl.readPixels(32, 32, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, p);
      return p[0] > 200 && p[2] < 50 ? "red" : p[2] > 200 && p[0] < 50 ? "blue" : "other";
    };
    const out = [await color()];
    const colors = [
      ["case", ["==", "a", "A", ["collator", {}]], "#f00", "#00f"],
      ["case", ["==", ["resolved-locale", ["collator", { "locale": "dk" }]], "en-US"], "#f00", "#00f"],
      ["case", ["<", ["distance", { type: "Polygon", coordinates: [[[-0.1, -0.1], [0.1, -0.1], [0.1, 0.1], [-0.1, 0.1], [-0.1, -0.1]]] }], 1], "#f00", "#00f"],
      ["case", ["<", ["distance", { type: "Polygon", coordinates: [[[4, 4], [5, 4], [5, 5], [4, 5], [4, 4]]] }], 1], "#f00", "#00f"],
    ];
    for (const value of colors) {
      map.setPaintProperty("c", "circle-color", value);
      out.push(await color());
    }
    map.remove();
    return out;
  });
  assert.deepEqual(seen, ["blue", "red", "red", "red", "blue"]);
});
