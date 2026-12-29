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

test("setFog and getFog draw fog as sky, warn for unsupported parts and yield to sky", async () => {
  const seen = await browser.run(async ({ Map }) => {
    const warnings = [];
    const oldWarn = console.warn;
    console.warn = (...args) => warnings.push(args.join(" "));
    try {
      const container = document.body.appendChild(document.createElement("div"));
      container.style.cssText = "width: 64px; height: 200px";
      const map = new Map({ container, attributionControl: false, preserveDrawingBuffer: true, zoom: 10, pitch: 80, maxPitch: 85, style: {
        version: 8, sources: {}, layers: [{ id: "b", type: "background", paint: { "background-color": "#000" } }],
      } });
      const errors = [];
      map.on("error", ({ error }) => errors.push(error.message));
      const look = async () => {
        if (!map.loaded()) await map.once("idle");
        await map.once("render", map.triggerRepaint());
        const copy = document.createElement("canvas");
        [copy.width, copy.height] = [1, 200];
        const all = copy.getContext("2d");
        all.drawImage(map.getCanvas(), 0, 0, 1, 200);
        return [2, 56].map((y) => [...all.getImageData(0, y, 1, 1).data.slice(0, 3)]);
      };
      await look();
      const empty = map.getFog();
      const fog = { color: "#ff0000", "high-color": "#0000ff", "horizon-blend": 0, "star-intensity": 0.5 };
      map.setFog(fog);
      const drawn = await look();
      const kept = map.getFog();
      map.setSky({ "sky-color": "#00ff00", "sky-horizon-blend": 0 });
      const skyWins = await look();
      map.setFog(5).setFog(null);
      const cleared = map.getFog();
      map.remove();
      return { empty, drawn, kept, same: JSON.stringify(kept) === JSON.stringify(fog), skyWins, cleared, warnings, errors };
    } finally {
      console.warn = oldWarn;
    }
  });
  assert.equal(seen.empty, null);
  assert.ok(seen.same);
  assert.equal(seen.cleared, null);
  assert.deepEqual(seen.drawn[0], [0, 0, 255]);
  assert.ok(seen.drawn[1][0] > 180 && seen.drawn[1][2] === 0, `${seen.drawn[1]}`);
  assert.deepEqual(seen.skyWins[0], [0, 255, 0]);
  assert.ok(seen.warnings.some((w) => w.includes("star-intensity of fog")));
  assert.deepEqual(seen.errors, ["setFog: fog must be an object"]);
});
