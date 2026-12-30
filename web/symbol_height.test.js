import assert from "node:assert/strict";
import { after, test } from "node:test";
import { openBrowser } from "../tests/browser/open_browser.js";

const browser = await openBrowser({});
after(() => browser.close());

// Runs in the page, so it brings all it needs.

test("raised icons are drawn higher, and follow the feature's height", async () => {
  const seen = await browser.run(async ({ Map }) => {
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 200px; height: 200px";
    const at = (lng, height) => ({ type: "Feature", properties: { height }, geometry: { type: "Point", coordinates: [lng, 0] } });
    const map = new Map({ container, pixelRatio: 1, preserveDrawingBuffer: true, center: [0, 0], zoom: 12, pitch: 60,
      style: { version: 8, sources: { places: { type: "geojson", data: { type: "FeatureCollection", features: [at(-0.005, 0), at(0.005, 300)] } } },
        layers: [{ id: "icons", type: "symbol", source: "places", layout: { "icon-image": "dot", "icon-allow-overlap": true, "icon-ignore-placement": true,
          "symbol-height-offset": ["get", "height"], "symbol-height-anchor": "ground" } }] } });
    map.addImage("dot", { width: 10, height: 10, data: new Uint8Array(400).fill(255) });
    // The middle of the red pixels left and right of the middle, from the bottom of the screen.
    const look = async () => {
      await map.once("idle");
      const gl = map.getCanvas().getContext("webgl2");
      const all = new Uint8Array(160000);
      gl.readPixels(0, 0, 200, 200, gl.RGBA, gl.UNSIGNED_BYTE, all);
      const sums = [[0, 0], [0, 0]];
      for (let i = 0; i < all.length; i += 4) {
        if (!(all[i] > 200 && all[i + 1] > 200 && all[i + 2] > 200)) continue;
        const x = (i / 4) % 200, y = Math.floor(i / 800);
        sums[x < 100 ? 0 : 1][0]++;
        sums[x < 100 ? 0 : 1][1] += y;
      }
      return sums.map(([n, sum]) => sum / n);
    };
    const raised = await look();
    map.setLayoutProperty("icons", "symbol-height-offset", 0);
    const flat = await look();
    map.setLayoutProperty("icons", "symbol-height-offset", 300);
    map.setLayoutProperty("icons", "symbol-height-anchor", "absolute");
    const absolute = await look();
    map.remove();
    return { raised, flat, absolute };
  });
  assert.ok(seen.raised[1] > seen.raised[0] + 5, JSON.stringify(seen.raised));
  assert.ok(Math.abs(seen.flat[1] - seen.flat[0]) < 2, JSON.stringify(seen.flat));
  assert.ok(Math.abs(seen.absolute[1] - seen.absolute[0]) < 2 && seen.absolute[0] > seen.flat[0] + 5, JSON.stringify(seen.absolute));
});

test("a zoom expression for the height sees the whole zoom of the tile, also between whole zooms", async () => {
  const seen = await browser.run(async ({ Map }) => {
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 200px; height: 200px";
    const map = new Map({ container, pixelRatio: 1, preserveDrawingBuffer: true, center: [0, 0], zoom: 2.5, pitch: 60,
      style: { version: 8, sources: { places: { type: "geojson", data: { type: "Point", coordinates: [0, 0] } } },
        layers: [{ id: "icons", type: "symbol", source: "places", layout: { "icon-image": "dot", "icon-allow-overlap": true, "icon-ignore-placement": true,
          "symbol-height-offset": ["interpolate", ["linear"], ["zoom"], 2, 0, 3, 500000], "symbol-height-anchor": "ground" } }] } });
    map.addImage("dot", { width: 10, height: 10, data: new Uint8Array(400).fill(255) });
    const read = () => {
      const gl = map.getCanvas().getContext("webgl2");
      const all = new Uint8Array(160000);
      gl.readPixels(0, 0, 200, 200, gl.RGBA, gl.UNSIGNED_BYTE, all);
      let count = 0, sum = 0;
      for (let i = 0; i < all.length; i += 4) {
        if (!(all[i] > 200 && all[i + 1] > 200 && all[i + 2] > 200)) continue;
        count++;
        sum += Math.floor(i / 800);
      }
      return sum / count;
    };
    await map.once("idle");
    const low = read();
    const idle = new Promise((resolve) => map.once("idle", resolve));
    map.jumpTo({ zoom: 2.9 });
    await idle;
    const almost = read();
    const nextIdle = new Promise((resolve) => map.once("idle", resolve));
    map.jumpTo({ zoom: 3 });
    await nextIdle;
    const whole = read();
    map.remove();
    return { low, almost, whole };
  });
  assert.ok(Math.abs(seen.almost - seen.low) < 1, JSON.stringify(seen));
  assert.ok(seen.whole > seen.low + 5, JSON.stringify(seen));
});
