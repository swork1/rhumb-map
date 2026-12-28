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
