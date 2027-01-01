import assert from "node:assert/strict";
import { after, test } from "node:test";
import { openBrowser } from "../tests/browser/open_browser.js";

const style = { version: 8, sources: {}, layers: [] };
const browser = await openBrowser({ files: { "/alt.json": JSON.stringify(style) } });
after(() => browser.close());

test("horizontal FOV, pixel ratio, redraw, transformRequest, and target elevation", async () => {
  const got = await browser.run(async ({ Map }, style) => {
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 200px; height: 200px";
    const map = new Map({ container, style, pixelRatio: 2 });
    const square = [map.getVerticalFieldOfView(), map.getHorizontalFieldOfView()];
    container.style.width = "400px";
    map.resize();
    const wide = map.getHorizontalFieldOfView();
    const ratios = [map.getPixelRatio()];
    map.setStyle({ version: 8, sources: {}, layers: [{ id: "bg", type: "background", paint: { "background-color": "#ff0000" } }] });
    await map.once("style.load");
    map.setPixelRatio(1.5);
    const gl = map.getCanvas().getContext("webgl2");
    const pixel = new Uint8Array(4);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
    ratios.push(map.getPixelRatio(), map.getCanvas().width, [...pixel]);
    map.setPixelRatio(0);
    ratios.push(map.getPixelRatio() === (window.devicePixelRatio || 1));

    let renders = 0;
    map.on("render", () => { renders += 1; });
    map.redraw();
    const drewNow = renders;

    const elevation = map.getCameraTargetElevation();
    const seen = [];
    map.setTransformRequest((url, kind) => { seen.push([url, kind]); return { url: "/alt.json" }; });
    map.setStyle("/orig.json");
    await map.once("style.load");

    map.remove();
    map.redraw();
    return { square, wide, ratios, drewNow, rendersAfterRemove: renders, elevation, seen };
  }, style);

  assert.ok(Math.abs(got.square[0] - got.square[1]) < 1e-6);
  assert.ok(got.wide > got.square[1]);
  assert.deepEqual(got.ratios, [2, 1.5, 600, [255, 0, 0, 255], true]);
  assert.equal(got.drewNow, 1);
  assert.equal(got.elevation, 0);
  assert.deepEqual(got.seen, [["/orig.json", "Style"]]);
});

test("isPointOnSurface distinguishes sky from ground on tilted maps", async () => {
  const got = await browser.run(({ Map }, style) => {
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 400px; height: 300px";
    const map = new Map({ container, style, maxPitch: 85, zoom: 5, pitch: 0 });
    const flat = [map.isPointOnSurface([200, 0]), map.isPointOnSurface([200, 150])];
    map.setPitch(85);
    const tilted = [map.isPointOnSurface([200, 0]), map.isPointOnSurface([200, 150]), map.isPointOnSurface({ x: 200, y: 290 })];
    map.remove();
    return { flat, tilted, afterRemove: map.isPointOnSurface([200, 150]) };
  }, style);

  assert.deepEqual(got.flat, [true, true]);
  assert.deepEqual(got.tilted, [false, true, true]);
  assert.equal(got.afterRemove, false);
});

test("calculateCameraOptionsFromTo matches eye and rejects identical points", async () => {
  const got = await browser.run(({ Map }, style) => {
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 600px; height: 400px";
    const map = new Map({ container, style, center: [10, 40], zoom: 12, bearing: 35, pitch: 50 });
    const pos = map.getFreeCameraOptions().position;
    const opts = map.calculateCameraOptionsFromTo(pos.toLngLat(), pos.toAltitude(), [10, 40], 0);
    let threw = false;
    try { map.calculateCameraOptionsFromTo([1, 2], 5, [1, 2], 5); } catch { threw = true; }
    map.remove();
    return { lon: opts.center.lng, lat: opts.center.lat, zoom: opts.zoom, bearing: opts.bearing, pitch: opts.pitch, threw };
  }, style);

  assert.ok(Math.abs(got.lon - 10) < 1e-6);
  assert.ok(Math.abs(got.lat - 40) < 1e-6);
  assert.ok(Math.abs(got.zoom - 12) < 1e-4);
  assert.ok(Math.abs(got.bearing - 35) < 1e-4);
  assert.ok(Math.abs(got.pitch - 50) < 1e-4);
  assert.equal(got.threw, true);
});

test("no-op Map options do not warn, unknown ones still do, and failIfMajorPerformanceCaveat reaches WebGL", async () => {
  const got = await browser.run(({ Map }, style) => {
    const warnings = [];
    const origWarn = console.warn;
    console.warn = (...args) => warnings.push(args.join(" "));
    let contextAttrs;
    const origGetContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, attrs) {
      if (type === "webgl2") contextAttrs = attrs;
      return origGetContext.call(this, type, attrs);
    };
    try {
      const container = document.body.appendChild(document.createElement("div"));
      container.style.cssText = "width: 100px; height: 100px";
      const map = new Map({ container, style, logoPosition: "top-left", collectResourceTiming: true, performanceMetricsCollection: false, testMode: true, refreshExpiredTiles: false, anisotropicFilterPitch: 30, failIfMajorPerformanceCaveat: true });
      const caveat = contextAttrs?.failIfMajorPerformanceCaveat;
      const noneForKnown = [...warnings];
      const map2 = new Map({ container, style, refreshExpiredTiles: true, unknownOption: 1 });
      const forMissing = warnings.slice(noneForKnown.length);
      map.remove();
      map2.remove();
      return { noneForKnown, forMissing, caveat };
    } finally {
      console.warn = origWarn;
      HTMLCanvasElement.prototype.getContext = origGetContext;
    }
  }, style);

  assert.deepEqual(got.noneForKnown, []);
  assert.ok(got.forMissing.some((w) => w.includes("unknownOption")));
  assert.equal(got.caveat, true);
});

test("dragPan options and dragPan.enable configure throw gliding", async () => {
  const got = await browser.run(async ({ Map }, style) => {
    const origSet = Element.prototype.setPointerCapture;
    const origHas = Element.prototype.hasPointerCapture;
    Element.prototype.setPointerCapture = () => {};
    Element.prototype.hasPointerCapture = () => true;
    try {
      const container = document.body.appendChild(document.createElement("div"));
      container.style.cssText = "width: 300px; height: 300px";
      const map = new Map({ container, style, center: [0, 0], zoom: 2, dragPan: { linearity: 0, maxSpeed: 1000, deceleration: 2000 } });
      const drag = async () => {
        const el = map.getCanvas();
        const r = el.getBoundingClientRect();
        el.dispatchEvent(new PointerEvent("pointerdown", { pointerId: 1, pointerType: "mouse", clientX: r.left + 150, clientY: r.top + 150, button: 0, bubbles: true }));
        for (let i = 1; i <= 5; i++) {
          el.dispatchEvent(new PointerEvent("pointermove", { pointerId: 1, pointerType: "mouse", clientX: r.left + 150 - i * 16, clientY: r.top + 150, buttons: 1, bubbles: true }));
          await new Promise((res) => setTimeout(res, 10));
        }
        el.dispatchEvent(new PointerEvent("pointerup", { pointerId: 1, pointerType: "mouse", clientX: r.left + 70, clientY: r.top + 150, button: 0, bubbles: true }));
        const afterUp = map.getCenter().lng;
        await new Promise((res) => setTimeout(res, 200));
        return Math.abs(map.getCenter().lng - afterUp);
      };
      const still = await drag();
      map.dragPan.enable({ linearity: 0.5, maxSpeed: 1400, deceleration: 1000, easing: (t) => t });
      const glided = await drag();
      map.remove();
      return { still, glided };
    } finally {
      Element.prototype.setPointerCapture = origSet;
      Element.prototype.hasPointerCapture = origHas;
    }
  }, style);

  assert.equal(got.still, 0);
  assert.ok(got.glided > 1, `expected glide > 1, got ${got.glided}`);
});

test("renderstart fires before render, sourcedata carries tile, and failed tiles report tile and sourceId", async () => {
  const got = await browser.run(async ({ Map }) => {
    const origFetch = window.fetch;
    window.fetch = async (url, init) => String(url).includes("/fail/") ? new Response("boom", { status: 500 }) : origFetch(url, init);
    try {
      const container = document.body.appendChild(document.createElement("div"));
      container.style.cssText = "width: 256px; height: 256px";
      const map = new Map({ container, zoom: 0, center: [0, 0] });
      const order = [];
      const tiles = [];
      const errors = [];
      map.on("renderstart", () => order.push("renderstart"));
      map.on("render", () => order.push("render"));
      map.on("sourcedata", (e) => { if (e.tile) tiles.push([e.sourceId, e.tile.tileID.canonical]); });
      map.on("error", (e) => errors.push([e.sourceId, e.tile?.tileID?.canonical]));
      map.setStyle({ version: 8, sources: { bad: { type: "raster", tiles: ["/fail/{z}/{x}/{y}.png"], maxzoom: 0 } }, layers: [{ id: "b", type: "raster", source: "bad" }] });
      await map.once("idle");
      map.remove();
      return { order: order.slice(0, 2), tiles, errors };
    } finally {
      window.fetch = origFetch;
    }
  });

  assert.deepEqual(got.order, ["renderstart", "render"]);
  assert.deepEqual(got.tiles[0], ["bad", { z: 0, x: 0, y: 0 }]);
  assert.deepEqual(got.errors[0], ["bad", { z: 0, x: 0, y: 0 }]);
});

test("the default export has the fields pages set on the library", async () => {
  const got = await browser.run(async (all) => {
    const library = all.default;
    const before = [library.accessToken, library.baseApiUrl, library.workerCount, library.maxParallelImageRequests, library.workerUrl];
    library.accessToken = "key";
    library.baseApiUrl = "https://example.com";
    library.workerCount = 4;
    library.maxParallelImageRequests = 8;
    library.workerUrl = "/worker.js";
    const after = [library.accessToken, library.baseApiUrl, library.workerCount, library.maxParallelImageRequests, library.workerUrl,
      all.getWorkerCount(), all.getMaxParallelImageRequests(), all.getWorkerUrl()];
    let stored;
    library.clearStorage((error) => { stored = error; });
    await new Promise((resolve) => setTimeout(resolve, 5));
    Object.assign(library, { workerCount: 1, maxParallelImageRequests: 16, workerUrl: "" });
    return { before, after, stored, hasDefault: "default" in library };
  });
  assert.deepEqual(got.before, ["", "", 1, 16, ""]);
  assert.deepEqual(got.after, ["key", "https://example.com", 4, 8, "/worker.js", 4, 8, "/worker.js"]);
  assert.equal(got.stored, null);
  assert.equal(got.hasDefault, false);
});
