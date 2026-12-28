import assert from "node:assert/strict";
import { after, test } from "node:test";
import { openBrowser } from "../tests/browser/open_browser.js";

const browser = await openBrowser();
after(() => browser.close());

test("a steep map has a sky and fog, over flat ground and behind hills", async () => {
  const seen = await browser.run(async ({ Map }) => {
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 64px; height: 200px";
    const low = document.createElement("canvas");
    low.width = low.height = 4;
    const drawing = low.getContext("2d");
    drawing.fillStyle = "rgb(1, 134, 160)"; // 0 meters in the encoding of Mapbox.
    drawing.fillRect(0, 0, 4, 4);
    const map = new Map({ container, attributionControl: false, preserveDrawingBuffer: true, zoom: 10, pitch: 80, maxPitch: 85, style: { version: 8,
      sources: { heights: { type: "raster-dem", tiles: [low.toDataURL()], maxzoom: 0 } }, layers: [{ id: "b", type: "background", paint: { "background-color": "#000" } }] } });
    const errors = [];
    map.on("error", ({ error }) => errors.push(error.message));
    const colors = () => {
      const copy = document.createElement("canvas");
      [copy.width, copy.height] = [1, 200];
      const all = copy.getContext("2d");
      all.drawImage(map.getCanvas(), 0, 0, 1, 200);
      return [2, 56, 150].map((y) => [...all.getImageData(0, y, 1, 1).data.slice(0, 3)]);
    };
    const look = async () => { if (!map.loaded()) await map.once("idle"); await map.once("render", map.triggerRepaint()); return colors(); };
    await look();
    const sky = { "sky-color": "#00f", "sky-horizon-blend": 0, "fog-color": "#f00", "horizon-color": "#f00", "fog-ground-blend": 0 };
    map.setSky(sky);
    const flat = await look();
    map.setTerrain({ source: "heights" });
    const hilly = await look();
    const same = JSON.stringify(map.getSky()) === JSON.stringify(sky);
    map.setTerrain();
    map.setSky();
    const none = await look();
    const gone = map.getSky();
    map.remove();
    return { flat, hilly, none, same, gone, errors };
  });
  assert.deepEqual(seen.errors, []);
  assert.ok(seen.same);
  assert.equal(seen.gone, undefined);
  for (const [sky, far, near] of [seen.flat, seen.hilly]) {
    assert.deepEqual(sky, [0, 0, 255]);
    assert.ok(far[0] > 180 && far[2] === 0, `${far}`);
    assert.deepEqual(near, [0, 0, 0]);
  }
  assert.deepEqual(seen.none, [[0, 0, 0], [0, 0, 0], [0, 0, 0]]);
});
