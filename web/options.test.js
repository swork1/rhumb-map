import assert from "node:assert/strict";
import { createServer } from "node:http";
import { after, test } from "node:test";
import { openBrowser } from "../tests/browser/open_browser.js";

// 1x1 solid red and 1x1 solid blue PNGs.
const RED = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
const BLUE = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPj/HwADBwIAMCbHYQAAAABJRU5ErkJggg==", "base64");
const counts = new Map();
const server = createServer((request, response) => {
  const path = request.url;
  const n = (counts.get(path) ?? 0) + 1;
  counts.set(path, n);
  response.writeHead(200, { "content-type": "image/png", "cache-control": "max-age=1", "access-control-allow-origin": "*" });
  response.end(n === 1 ? RED : BLUE);
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await openBrowser({});
after(async () => {
  await browser.close();
  server.closeAllConnections();
  server.close();
});

const style = { version: 8, sources: {}, layers: [] };

test("anisotropicFilterPitch can be read, set, reset and checked", async () => {
  const got = await browser.run(({ Map }, style) => {
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 64px; height: 64px";
    const map = new Map({ container, style, anisotropicFilterPitch: 45 });
    const seen = [map.getAnisotropicFilterPitch()];
    map.setAnisotropicFilterPitch(90);
    seen.push(map.getAnisotropicFilterPitch());
    map.setAnisotropicFilterPitch(null);
    seen.push(map.getAnisotropicFilterPitch());
    map.setAnisotropicFilterPitch(30);
    map.setAnisotropicFilterPitch(undefined);
    seen.push(map.getAnisotropicFilterPitch());
    const errors = [];
    for (const value of [190, -1]) {
      try { map.setAnisotropicFilterPitch(value); } catch (error) { errors.push(error.message); }
    }
    try { new Map({ container, style, anisotropicFilterPitch: 190 }); } catch (error) { errors.push(error.message); }
    map.remove();
    return { seen, errors };
  }, style);
  assert.deepEqual(got.seen, [45, 90, 20, 20]);
  assert.deepEqual(got.errors, [
    "anisotropicFilterPitch must be less than or equal to 180",
    "anisotropicFilterPitch must be greater than or equal to 0",
    "anisotropicFilterPitch must be less than or equal to 180",
  ]);
});

async function expiry(base, refreshExpiredTiles) {
  return browser.run(async ({ Map }, { base, refreshExpiredTiles }) => {
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 64px; height: 64px";
    const kind = refreshExpiredTiles ? "on" : "off";
    const style = { version: 8, sources: { r: { type: "raster", tiles: [`${base}/${kind}/{z}/{x}/{y}.png`], maxzoom: 0 } },
      layers: [{ id: "sat", type: "raster", source: "r", paint: { "raster-fade-duration": 0 } }] };
    const map = new Map({ container, style, center: [0, 0], zoom: 0, pixelRatio: 1, fadeDuration: 0, interactive: false, attributionControl: false, preserveDrawingBuffer: true, refreshExpiredTiles });
    await map.once("idle");
    const gl = map.getCanvas().getContext("webgl2");
    const pixel = () => { const p = new Uint8Array(4); gl.readPixels(32, 32, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, p); return [...p]; };
    const first = pixel();
    const until = performance.now() + 2500;
    while (performance.now() < until) {
      await new Promise((resolve) => setTimeout(resolve, 100));
      const now = pixel();
      if (now.join() !== first.join()) break;
    }
    const second = pixel();
    map.remove();
    return { first, second };
  }, { base, refreshExpiredTiles });
}

test("a tile with an expiry is asked for again when it expires", async () => {
  const got = await expiry(base, true);
  assert.ok(got.first[0] > 100 && got.first[2] < 50, `${got.first}`);
  assert.ok(got.second[2] > 200 && got.second[0] < 50, `${got.second}`);
});

test("refreshExpiredTiles false keeps a tile after its expiry", async () => {
  const got = await expiry(base, false);
  await new Promise((resolve) => setTimeout(resolve, 1300));
  assert.deepEqual(got.second, got.first);
  assert.equal(counts.get("/off/0/0/0.png"), 1);
});
