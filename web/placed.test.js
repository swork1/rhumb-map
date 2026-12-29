import assert from "node:assert/strict";
import { after, test } from "node:test";
import { openBrowser } from "../tests/browser/open_browser.js";

const RED = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
const browser = await openBrowser({ files: { "/red.png": RED } });
after(() => browser.close());

test("pictures and canvases lie on the map, and the page changes them", async () => {
  const seen = await browser.run(async ({ Map }) => {
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 64px; height: 64px";
    const canvas = Object.assign(document.createElement("canvas"), { width: 4, height: 4 });
    const fill = (color) => { const pen = canvas.getContext("2d"); pen.fillStyle = color; pen.fillRect(0, 0, 4, 4); };
    fill("#0f0");
    const [left, right] = [[[-80, 60], [-10, 60], [-10, -60], [-80, -60]], [[10, 60], [80, 60], [80, -60], [10, -60]]];
    const map = new Map({
      container, interactive: false, attributionControl: false, preserveDrawingBuffer: true, center: [0, 0], zoom: 0, pixelRatio: 8,
      style: { version: 8, sources: { p: { type: "image", url: "/red.png", coordinates: left }, empty: { type: "image", coordinates: left } }, layers: [
        { id: "p", type: "raster", source: "p", paint: { "raster-fade-duration": 0 } }, { id: "empty", type: "raster", source: "empty", paint: { "raster-fade-duration": 0 } }] },
    });
    const errors = [];
    map.on("error", ({ error }) => errors.push(error.message));
    const colors = () => {
      const gl = map.getCanvas().getContext("webgl2");
      return [64, 448].map((x) => { const one = new Uint8Array(4); gl.readPixels(x, 256, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, one); return one.join(); });
    };
    const drawn = async () => { const done = map.once("render"); map.triggerRepaint(); await done; return colors(); };
    await map.once("idle");
    const found = { image: colors() };
    map.addSource("c", { type: "canvas", canvas, coordinates: right, animate: false });
    map.addLayer({ id: "c", type: "raster", source: "c", paint: { "raster-fade-duration": 0 } });
    await map.once("idle");
    found.canvas = colors();
    fill("#00f");
    found.still = await drawn();
    map.getSource("c").play();
    found.playing = await drawn();
    map.getSource("c").pause();
    map.getSource("empty").updateImage({ image: canvas });
    await map.once("idle");
    found.given = colors();
    map.getSource("empty").setCoordinates(right);
    map.getSource("p").setCoordinates(right);
    map.removeLayer("c");
    found.moved = await drawn();
    found.kept = [map.getSource("p").serialize().url, map.getSource("c").getCanvas() === canvas, map.getSource("p").getWarp()];
    map.removeSource("c");
    found.gone = map.getSource("c") === undefined;
    map.remove();
    return { ...found, errors };
  });
  const [green, blue, nothing] = ["0,255,0,255", "0,0,255,255", "0,0,0,0"];
  assert.deepEqual(seen.errors, []);
  assert.match(seen.image[0], /^12\d,0,0,12\d$/);
  assert.equal(seen.image[1], nothing);
  assert.deepEqual([seen.canvas[1], seen.still[1], seen.playing[1], seen.given[0]], [green, green, blue, blue]);
  assert.deepEqual(seen.moved, [nothing, blue]);
  assert.deepEqual(seen.kept, ["/red.png", true, "auto"]);
  assert.ok(seen.gone);
});
