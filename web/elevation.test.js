import assert from "node:assert/strict";
import { after, test } from "node:test";
import { openBrowser } from "../tests/browser/open_browser.js";

const browser = await openBrowser();
after(() => browser.close());

test("the center follows the ground unless it is given a height", async () => {
  const seen = await browser.run(async ({ Map }) => {
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 64px; height: 64px";
    const picture = document.createElement("canvas");
    picture.width = picture.height = 4;
    const drawing = picture.getContext("2d");
    drawing.fillStyle = "rgb(1, 173, 176)"; // 1000 meters in the encoding of Mapbox.
    drawing.fillRect(0, 0, 4, 4);
    const map = new Map({ container, attributionControl: false, center: [0, 0], zoom: 10, maxPitch: 180, style: { version: 8,
      sources: { heights: { type: "raster-dem", tiles: [picture.toDataURL()], maxzoom: 0 } },
      terrain: { source: "heights" }, layers: [{ id: "b", type: "background", paint: { "background-color": "#000" } }] } });
    const errors = [];
    map.on("error", ({ error }) => errors.push(error.message));
    if (!map.loaded()) await map.once("idle");
    const start = [map.getCenterElevation(), map.getCameraTargetElevation(), map.getCenterClampedToGround(), map.queryTerrainElevation([0, 0])];
    map.setPitch(95);
    const steep = map.getPitch();
    map.setCenterClampedToGround(false);
    map.setCenterElevation(250);
    const free = [map.getCenterClampedToGround(), map.getCenterElevation(), map.getCameraTargetElevation()];
    map.jumpTo({ center: [0.1, 0] });
    const moved = map.getCenterElevation();
    map.setCenterClampedToGround(true);
    map.jumpTo({ center: [0, 0] });
    const clamped = map.getCenterElevation();
    map.remove();
    return { start, steep, free, moved, clamped, errors };
  });
  assert.deepEqual(seen.errors, []);
  assert.deepEqual(seen.start, [1000, 1000, true, 1000]);
  assert.ok(seen.steep > 85 && seen.steep < 90, `the eye is in the ground at ${seen.steep}`);
  assert.deepEqual(seen.free, [false, 250, 250]);
  assert.equal(seen.moved, 250);
  assert.equal(seen.clamped, 1000);
});

test("the options set the elevation and whether it follows the ground", async () => {
  const seen = await browser.run(async ({ Map }) => {
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 64px; height: 64px";
    const style = { version: 8, sources: {}, layers: [{ id: "b", type: "background", paint: { "background-color": "#000" } }] };
    const map = new Map({ container, attributionControl: false, style, center: [10, 20], zoom: 4, elevation: 120, centerClampedToGround: false, maxPitch: 180 });
    if (!map.loaded()) await map.once("idle");
    const start = [map.getCenterElevation(), map.getCenterClampedToGround(), map.getPitch()];
    map.setPitch(95);
    const steep = map.getPitch();
    map.jumpTo({ elevation: 40 });
    const changed = map.getCenterElevation();
    map.setCenterClampedToGround(true);
    map.jumpTo({ center: [11, 21] });
    const clamped = map.getCenterElevation();
    map.remove();
    return { start, steep, changed, clamped };
  });
  assert.deepEqual(seen.start, [120, false, 0]);
  assert.ok(seen.steep > 90 && seen.steep < 90.1, `the eye is below the sea at ${seen.steep}`);
  assert.equal(seen.changed, 40);
  assert.equal(seen.clamped, 0);
});
