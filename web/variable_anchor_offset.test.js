import assert from "node:assert/strict";
import { after, test } from "node:test";
import { openBrowser } from "../tests/browser/open_browser.js";

const browser = await openBrowser({});
after(() => browser.close());

// Runs in the page, so it brings all it needs.

test("the offset of a variable anchor can come from the feature, between two stops", async () => {
  const seen = await browser.run(async ({ Map }) => {
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 200px; height: 200px";
    const at = (x) => ({ type: "Feature", properties: { x }, geometry: { type: "Point", coordinates: [0, 0] } });
    const map = new Map({ container, pixelRatio: 1, preserveDrawingBuffer: true, center: [0, 0], zoom: 3, localFontFamily: "Arial", style: { version: 8,
      sources: { place: { type: "geojson", data: at(0) } },
      layers: [{ id: "words", type: "symbol", source: "place", layout: { "text-field": "■", "text-size": 20, "text-allow-overlap": true,
        "text-variable-anchor-offset": ["interpolate", ["linear"], ["get", "x"], 0, ["literal", ["top", [0, 0]]], 10, ["literal", ["top", [0, 1]]]] },
        paint: { "text-color": "#f00" } }] } });
    // How far up from the bottom of the canvas the red pixels are, on average.
    const look = async () => {
      await map.once("idle");
      const gl = map.getCanvas().getContext("webgl2");
      const all = new Uint8Array(160000);
      gl.readPixels(0, 0, 200, 200, gl.RGBA, gl.UNSIGNED_BYTE, all);
      let count = 0, sum = 0;
      for (let i = 0; i < all.length; i += 4) if (all[i] > 250 && all[i + 2] < 20) { count++; sum += Math.floor(i / 800); }
      return count > 20 ? sum / count : -1;
    };
    await map.once("idle");
    const heights = [];
    for (const x of [0, 10, 5]) {
      map.getSource("place").setData(at(x));
      heights.push(await look());
    }
    map.remove();
    return heights;
  });
  const [low, high, middle] = seen;
  assert.ok(low > 20 && high > 20, String(seen));
  assert.ok(low - high > 10, String(seen));
  assert.ok(middle < low - 3 && middle > high + 3, String(seen));
});
