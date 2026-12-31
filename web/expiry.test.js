import assert from "node:assert/strict";
import { createServer } from "node:http";
import { after, test } from "node:test";
import { openBrowser } from "../tests/browser/open_browser.js";

const RED = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
const BLUE = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPj/HwADBwIAMCbHYQAAAABJRU5ErkJggg==", "base64");
const MVT = Uint8Array.from([
  0x1a, 0x21, 0x78, 0x02, 0x0a, 0x04, 0x6c, 0x61, 0x6e, 0x64, 0x28, 0x80, 0x20, 0x12, 0x14,
  0x08, 0x07, 0x18, 0x03, 0x22, 0x0e,
  0x09, 0x00, 0x00,
  0x1a, 0xfe, 0x3f, 0x00, 0x00, 0xfe, 0x3f, 0xfd, 0x3f, 0x00, 0x0f,
]);
const counts = new Map();
const server = createServer((request, response) => {
  const path = request.url;
  const n = (counts.get(path) ?? 0) + 1;
  counts.set(path, n);
  const answer = (body, type, age) => {
    response.writeHead(200, { "content-type": type, "cache-control": `max-age=${age}`, "access-control-allow-origin": "*" });
    response.end(body);
  };
  if (path.startsWith("/raster/")) {
    const delay = n === 1 ? 0 : 250;
    setTimeout(() => answer(n === 1 ? RED : BLUE, "image/png", path.startsWith("/raster/huge/") ? 3000000 : 1), delay);
  } else if (path.startsWith("/vector/")) {
    const delay = n === 1 ? 0 : 250;
    setTimeout(() => answer(Buffer.from(MVT), "application/vnd.mapbox-vector-tile", 1), delay);
  } else if (path.startsWith("/clear/")) {
    answer(RED, "image/png", path.startsWith("/clear/quiet/") ? 4 : 1); // The quiet one gives a slow computer time to draw before it expires.
  } else {
    response.writeHead(404).end();
  }
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await openBrowser({});
after(async () => {
  await browser.close();
  server.closeAllConnections();
  server.close();
});

test("pixels never go to the background while a raster tile renews, and it does not fade again", async () => {
  const got = await browser.run(async ({ Map }, { base }) => {
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 64px; height: 64px";
    const style = { version: 8, sources: { r: { type: "raster", tiles: [`${base}/raster/renew/{z}/{x}/{y}.png`], maxzoom: 0 } },
      layers: [{ id: "sat", type: "raster", source: "r", paint: { "raster-fade-duration": 500 } }] };
    const map = new Map({ container, style, center: [0, 0], zoom: 0, pixelRatio: 1, fadeDuration: 0, interactive: false, attributionControl: false, preserveDrawingBuffer: true });
    const gl = map.getCanvas().getContext("webgl2");
    const frames = [];
    map.on("render", () => {
      const p = new Uint8Array(4);
      gl.readPixels(32, 32, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, p);
      frames.push([...p]);
    });
    await map.once("load");
    const until = performance.now() + 3500;
    while (performance.now() < until && !frames.some((f) => f[2] > 0)) await new Promise((r) => setTimeout(r, 50));
    map.remove();
    return frames;
  }, { base });
  const first = got.findIndex((f) => f[0] > 0 && f[2] === 0 && f[3] > 0);
  assert.ok(first >= 0, `${JSON.stringify(got)}`);
  const blue = got.findIndex((f) => f[2] > 0 && f[0] === 0);
  assert.ok(blue > first, `${JSON.stringify(got)}`);
  assert.deepEqual(got[blue], [0, 0, 255, 255], `the renewed tile faded again: ${JSON.stringify(got)}`);
  for (const f of got.slice(first)) {
    assert.ok(f[3] > 0, `a background frame: ${JSON.stringify(f)}`);
    assert.ok(f[2] === 0 || f[0] === 0, `a mixed frame: ${JSON.stringify(f)}`);
  }
  assert.ok((counts.get("/raster/renew/0/0/0.png") ?? 0) >= 2);
});

test("pixels never go to the background while a vector tile renews", async () => {
  const got = await browser.run(async ({ Map }, { base }) => {
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 64px; height: 64px";
    const style = { version: 8, sources: { v: { type: "vector", tiles: [`${base}/vector/{z}/{x}/{y}.mvt`], maxzoom: 0 } },
      layers: [
        { id: "bg", type: "background", paint: { "background-color": "white" } },
        { id: "land", type: "fill", source: "v", "source-layer": "land", paint: { "fill-color": "rgb(0, 255, 0)" } },
      ] };
    const map = new Map({ container, style, center: [0, 0], zoom: 0, pixelRatio: 1, fadeDuration: 0, interactive: false, attributionControl: false, preserveDrawingBuffer: true });
    const gl = map.getCanvas().getContext("webgl2");
    const frames = [];
    map.on("render", () => {
      const p = new Uint8Array(4);
      gl.readPixels(32, 32, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, p);
      frames.push([...p]);
    });
    await map.once("load");
    const until = performance.now() + 8000;
    while (performance.now() < until && performance.getEntriesByType("resource").filter((one) => one.name.includes("/vector/0/")).length < 2) await new Promise((r) => setTimeout(r, 50));
    await new Promise((r) => setTimeout(r, 300));
    map.remove();
    return frames;
  }, { base });
  const first = got.findIndex((f) => f[1] > 200 && f[0] < 50 && f[2] < 50);
  assert.ok(first >= 0, `${JSON.stringify(got)}`);
  for (const f of got.slice(first)) assert.deepEqual(f, [0, 255, 0, 255], `a background frame: ${JSON.stringify(f)}`);
  assert.ok((counts.get("/vector/0/0/0.mvt") ?? 0) >= 2);
});

test("a tile is renewed even when the time of a frame is behind the timer", async () => {
  const asked = await browser.run(async ({ Map }, { base }) => {
    const real = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (draw) => real((time) => draw(time - 40));
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 64px; height: 64px";
    const style = { version: 8, sources: { r: { type: "raster", tiles: [`${base}/clear/behind/{z}/{x}/{y}.png`], maxzoom: 0 } },
      layers: [{ id: "sat", type: "raster", source: "r", paint: { "raster-fade-duration": 0 } }] };
    const map = new Map({ container, style, center: [0, 0], zoom: 0, pixelRatio: 1, fadeDuration: 0, interactive: false, attributionControl: false });
    await map.once("load");
    const count = () => performance.getEntriesByType("resource").filter((one) => one.name.includes("/clear/behind/")).length;
    const until = performance.now() + 8000;
    while (performance.now() < until && count() < 3) await new Promise((r) => setTimeout(r, 50));
    map.remove();
    window.requestAnimationFrame = real;
    return count();
  }, { base });
  assert.ok(asked >= 3, `asked ${asked} times`);
});

test("the map has one expiry timer, ignores delays above 2^31 ms, and clears it on setStyle and remove", async () => {
  const got = await browser.run(async ({ Map }, { base }) => {
    const active = new Set();
    const delays = [];
    const realSet = window.setTimeout.bind(window), realClear = window.clearTimeout.bind(window);
    window.setTimeout = (fn, delay, ...rest) => {
      const id = realSet((...args) => { active.delete(id); fn(...args); }, delay, ...rest);
      if (delay > 0 && delay <= 2147483647) active.add(id);
      delays.push(delay);
      return id;
    };
    window.clearTimeout = (id) => { active.delete(id); return realClear(id); };
    const make = (kind, options = {}) => {
      const container = document.body.appendChild(document.createElement("div"));
      container.style.cssText = "width: 64px; height: 64px";
      const style = { version: 8, sources: { r: { type: "raster", tiles: [`${base}/${kind}/{z}/{x}/{y}.png`], maxzoom: 0 } },
        layers: [{ id: "sat", type: "raster", source: "r", paint: { "raster-fade-duration": 0 } }] };
      return new Map({ container, style, center: [0, 0], zoom: 0, pixelRatio: 1, fadeDuration: 0, interactive: false, attributionControl: false, ...options });
    };
    const huge = make("raster/huge");
    await huge.once("load");
    await new Promise((r) => setTimeout(r, 100));
    const hugeActive = active.size;
    huge.remove();
    const hugeAfter = active.size;
    const clear = make("clear");
    await clear.once("load");
    let renders = 0;
    clear.on("render", () => renders++);
    clear.setStyle({ version: 8, sources: {}, layers: [] });
    await clear.once("idle");
    const before = renders;
    await new Promise((r) => setTimeout(r, 1300));
    const afterWait = renders;
    const styleActive = active.size;
    clear.remove();
    const removedActive = active.size;
    window.setTimeout = realSet;
    window.clearTimeout = realClear;
    return { hugeActive, hugeAfter, delays: delays.filter((d) => d > 0), before, afterWait, styleActive, removedActive };
  }, { base });
  assert.equal(got.hugeActive, 0);
  assert.equal(got.hugeAfter, 0);
  assert.ok(got.delays.every((d) => d <= 2147483647), `${JSON.stringify(got.delays)}`);
  assert.equal(got.before, got.afterWait);
  assert.equal(got.styleActive, 0);
  assert.equal(got.removedActive, 0);
  assert.ok((counts.get("/clear/0/0/0.png") ?? 0) >= 1);
});

test("expiry is checked when tiles come or go and when its timer fires, not every frame", async () => {
  const got = await browser.run(async ({ Map }, { base }) => {
    const realSet = window.setTimeout.bind(window), realClear = window.clearTimeout.bind(window);
    let clears = 0, sets = 0;
    window.setTimeout = (fn, delay, ...rest) => { if (delay > 0 && delay <= 2147483647) sets++; return realSet(fn, delay, ...rest); };
    window.clearTimeout = (id) => { clears++; return realClear(id); };
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 64px; height: 64px";
    const style = { version: 8, sources: { r: { type: "raster", tiles: [`${base}/clear/quiet/{z}/{x}/{y}.png`], maxzoom: 0 } },
      layers: [{ id: "sat", type: "raster", source: "r", paint: { "raster-fade-duration": 0 } }] };
    const map = new Map({ container, style, center: [0, 0], zoom: 0, pixelRatio: 1, fadeDuration: 0, interactive: false, attributionControl: false });
    await map.once("load");
    await new Promise((r) => setTimeout(r, 100));
    const before = { clears, sets };
    for (let i = 0; i < 5; i++) { map.triggerRepaint(); await new Promise((r) => map.once("render", r)); }
    const after = { clears, sets };
    const until = performance.now() + 8000;
    while (performance.now() < until && sets === after.sets) await new Promise((r) => realSet(r, 50));
    const fired = { clears, sets };
    map.remove();
    window.setTimeout = realSet;
    window.clearTimeout = realClear;
    return { before, after, fired };
  }, { base });
  assert.deepEqual(got.after, got.before);
  assert.ok(got.fired.sets > got.after.sets, `${JSON.stringify(got)}`);
});
