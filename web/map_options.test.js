import assert from "node:assert/strict";
import { after, test } from "node:test";
import { openBrowser } from "../tests/browser/open_browser.js";

const browser = await openBrowser();
after(() => browser.close());

const style = { version: 8, sources: {}, layers: [] };

test("zoomSnap and zoomSnapOffset snap zoom, steps and fit", async () => {
  const got = await browser.run(({ Map }, style) => {
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 400px; height: 300px";
    const map = new Map({ container, style, center: [0, 0], zoom: 4, zoomSnap: 1 });
    const seen = { initial: map.getZoom(), snap: map.getZoomSnap(), offset: map.getZoomSnapOffset() };
    map.zoomTo(2.3, { animate: false });
    seen.zoomTo = map.getZoom();
    map.zoomIn({ animate: false });
    seen.in = map.getZoom();
    map.zoomOut({ animate: false });
    seen.out = map.getZoom();
    map.setZoomSnapOffset(0.25);
    seen.offset = map.getZoomSnapOffset();
    map.jumpTo({ zoom: 2.3 });
    seen.offsetZoom = map.getZoom();
    map.setZoomSnapOffset(0);
    map.setZoomSnap(0);
    map.zoomTo(2.3, { animate: false });
    seen.continuous = map.getZoom();
    map.zoomIn({ animate: false });
    seen.continuousIn = map.getZoom();
    map.setZoomSnap(1);
    const fit = map.cameraForBounds([[0, 0], [0.001, 0.001]], { maxZoom: 10.5 });
    seen.fit = fit.zoom;
    const errors = [];
    for (const bad of [-1, NaN, Infinity]) {
      try { map.setZoomSnap(bad); } catch (error) { errors.push(error.message); }
    }
    try { map.setZoomSnapOffset(Infinity); } catch (error) { errors.push(error.message); }
    map.remove();
    return { seen, errors };
  }, style);
  assert.deepEqual(got.seen, {
    initial: 4, snap: 1, offset: 0, zoomTo: 2, in: 3, out: 2, offset: 0.25, offsetZoom: 2.25, continuous: 2.3, continuousIn: 3.3, fit: 10,
  });
  assert.equal(got.errors.length, 4);
  assert.match(got.errors[0], /zoomSnap must be a finite number/);
  assert.match(got.errors[3], /zoomSnapOffset must be a finite number/);
});

test("a double tap zooms by a whole zoomSnap step", async () => {
  const got = await browser.run(async ({ Map }, style) => {
    Element.prototype.setPointerCapture = () => {};
    Element.prototype.hasPointerCapture = () => true;
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 400px; height: 300px";
    const map = new Map({ container, style, center: [0, 0], zoom: 4, zoomSnap: 2 });
    await map.once("idle");
    const canvas = map.getCanvas();
    const frame = () => new Promise(requestAnimationFrame);
    const tap = () => {
      canvas.dispatchEvent(new PointerEvent("pointerdown", { pointerId: 1, pointerType: "mouse", clientX: 200, clientY: 150, bubbles: true }));
      canvas.dispatchEvent(new PointerEvent("pointerup", { pointerId: 1, pointerType: "mouse", clientX: 200, clientY: 150, bubbles: true }));
    };
    tap();
    tap();
    await frame();
    while (map.isMoving()) await frame();
    const zoom = map.getZoom();
    map.remove();
    return zoom;
  }, style);
  assert.ok(Math.abs(got - 6) < 1e-9, `${got}`);
});

test("rotateSpeed and pitchSpeed change mouse turning and tilting", async () => {
  const got = await browser.run(async ({ Map }, style) => {
    Element.prototype.setPointerCapture = () => {};
    Element.prototype.hasPointerCapture = () => true;
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 400px; height: 300px";
    const frame = () => new Promise(requestAnimationFrame);
    const drag = async (options, x0, y0, x1, y1) => {
      const map = new Map({ container, style, center: [0, 0], zoom: 4, ...options });
      const canvas = map.getCanvas();
      canvas.dispatchEvent(new PointerEvent("pointerdown", { pointerId: 1, pointerType: "mouse", button: 2, clientX: x0, clientY: y0, bubbles: true }));
      canvas.dispatchEvent(new PointerEvent("pointermove", { pointerId: 1, pointerType: "mouse", clientX: x0 + 10, clientY: y0, bubbles: true }));
      canvas.dispatchEvent(new PointerEvent("pointermove", { pointerId: 1, pointerType: "mouse", clientX: x1, clientY: y1, bubbles: true }));
      await frame();
      canvas.dispatchEvent(new PointerEvent("pointerup", { pointerId: 1, pointerType: "mouse", button: 2, clientX: x1, clientY: y1, bubbles: true }));
      await frame();
      const seen = [map.getBearing(), map.getPitch()];
      map.remove();
      return seen;
    };
    const turned = await drag({ rotateSpeed: 2 }, 100, 150, 160, 150);
    const stopped = await drag({ rotateSpeed: 0 }, 100, 150, 160, 150);
    const tilted = await drag({ pitchSpeed: -1, pitch: 30 }, 100, 150, 100, 130);
    const inverted = await drag({ pitchSpeed: 1, pitch: 30 }, 100, 150, 100, 130);
    const flat = await drag({ pitchSpeed: 0, pitch: 30 }, 100, 150, 100, 130);
    return { turned, stopped, tilted, inverted, flat };
  }, style);
  assert.equal(Math.round(got.turned[0]), 100);
  assert.equal(got.stopped[0], 0);
  assert.deepEqual([Math.round(got.tilted[1]), Math.round(got.inverted[1]), Math.round(got.flat[1])], [50, 10, 30]);
});

test("aroundCenter zooms around the middle unless a switch says otherwise", async () => {
  const got = await browser.run(async ({ Map }, style) => {
    Element.prototype.setPointerCapture = () => {};
    Element.prototype.hasPointerCapture = () => true;
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 400px; height: 300px";
    const frame = () => new Promise(requestAnimationFrame);
    const wheelMap = async (options) => {
      const map = new Map({ container, style, center: [10, 20], zoom: 4, ...options });
      await map.once("idle");
      map.getCanvas().dispatchEvent(new WheelEvent("wheel", { clientX: 100, clientY: 50, deltaY: -150, bubbles: true, cancelable: true }));
      await frame();
      while (map.isMoving()) await frame();
      const seen = [map.getCenter().lng, map.getCenter().lat, map.getZoom()];
      map.remove();
      return seen;
    };
    const usual = await wheelMap({});
    const middle = await wheelMap({ aroundCenter: true });
    const pointer = await wheelMap({ aroundCenter: true, scrollZoom: { around: "pointer" } });
    const center = await wheelMap({ scrollZoom: { around: "center" } });
    const pinch = async (options) => {
      const map = new Map({ container, style, center: [10, 20], zoom: 4, ...options });
      await map.once("idle");
      const canvas = map.getCanvas();
      canvas.dispatchEvent(new PointerEvent("pointerdown", { pointerId: 1, pointerType: "touch", clientX: 100, clientY: 150, bubbles: true }));
      canvas.dispatchEvent(new PointerEvent("pointerdown", { pointerId: 2, pointerType: "touch", clientX: 200, clientY: 150, bubbles: true }));
      canvas.dispatchEvent(new PointerEvent("pointermove", { pointerId: 1, pointerType: "touch", clientX: 50, clientY: 150, bubbles: true }));
      canvas.dispatchEvent(new PointerEvent("pointermove", { pointerId: 2, pointerType: "touch", clientX: 250, clientY: 150, bubbles: true }));
      await frame();
      canvas.dispatchEvent(new PointerEvent("pointercancel", { pointerId: 1, pointerType: "touch", clientX: 50, clientY: 150, bubbles: true }));
      canvas.dispatchEvent(new PointerEvent("pointercancel", { pointerId: 2, pointerType: "touch", clientX: 250, clientY: 150, bubbles: true }));
      await frame();
      while (map.isMoving()) await frame();
      const seen = [map.getCenter().lng, map.getZoom()];
      map.remove();
      return seen;
    };
    const pinchUsual = await pinch({});
    const pinchMiddle = await pinch({ aroundCenter: true });
    const flags = new Map({ container, style, aroundCenter: true });
    const middleFlags = [flags.scrollZoom.isInMiddle, flags.touchZoomRotate.isInMiddle];
    flags.remove();
    const overrideMap = new Map({ container, style, aroundCenter: true, scrollZoom: { around: "pointer" }, touchZoomRotate: { around: "pointer" } });
    const overrideFlags = [overrideMap.scrollZoom.isInMiddle, overrideMap.touchZoomRotate.isInMiddle];
    overrideMap.remove();
    return { usual, middle, pointer, center, pinchUsual, pinchMiddle, middleFlags, overrideFlags };
  }, style);
  assert.ok(Math.abs(got.usual[0] - 10) > 0.01, "the wheel at the pointer moves the center");
  assert.deepEqual(got.middle.map((n) => Math.round(n * 1e6) / 1e6), [10, 20, 4.5]);
  assert.ok(Math.abs(got.pointer[0] - 10) > 0.01, "scrollZoom can choose the pointer");
  assert.equal(Math.round(got.center[0] * 1e6) / 1e6, 10);
  assert.deepEqual(got.middleFlags, [true, true]);
  assert.deepEqual(got.overrideFlags, [false, false]);
  assert.ok(got.pinchUsual[1] > 4 && got.pinchMiddle[1] > 4, JSON.stringify(got));
  assert.ok(Math.abs(got.pinchMiddle[0] - 10) < Math.abs(got.pinchUsual[0] - 10), JSON.stringify(got));
});

test("reduceMotion overrides the computer and stops throws, while undefined follows the computer", async () => {
  const got = await browser.run(async ({ Map }, style) => {
    const origMatch = window.matchMedia;
    const origSet = Element.prototype.setPointerCapture;
    const origHas = Element.prototype.hasPointerCapture;
    Element.prototype.setPointerCapture = () => {};
    Element.prototype.hasPointerCapture = () => true;
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 400px; height: 300px";
    const fly = (calm, options) => {
      window.matchMedia = () => ({ matches: calm });
      const map = new Map({ container, style, center: [10, 20], zoom: 4, ...options });
      map.flyTo({ center: [40, 30], zoom: 6 });
      const seen = { moving: map.isMoving(), zoom: map.getZoom(), lng: map.getCenter().lng };
      map.remove();
      return seen;
    };
    const calmTrue = fly(false, { reduceMotion: true });
    const calmFalse = fly(false, { reduceMotion: false });
    const calmOff = fly(true, { reduceMotion: false });
    const follow = fly(true, {});
    const noRespect = fly(true, { respectPrefersReducedMotion: false });
    const drag = async (options) => {
      const map = new Map({ container, style, center: [0, 0], zoom: 2, ...options });
      await map.once("idle");
      const el = map.getCanvas();
      const r = el.getBoundingClientRect();
      el.dispatchEvent(new PointerEvent("pointerdown", { pointerId: 1, pointerType: "mouse", clientX: r.left + 200, clientY: r.top + 150, button: 0, bubbles: true }));
      for (let i = 1; i <= 5; i++) {
        el.dispatchEvent(new PointerEvent("pointermove", { pointerId: 1, pointerType: "mouse", clientX: r.left + 200 - i * 20, clientY: r.top + 150, buttons: 1, bubbles: true }));
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
      el.dispatchEvent(new PointerEvent("pointerup", { pointerId: 1, pointerType: "mouse", clientX: r.left + 100, clientY: r.top + 150, button: 0, bubbles: true }));
      const at = map.getCenter().lng;
      await new Promise((resolve) => setTimeout(resolve, 200));
      const after = Math.abs(map.getCenter().lng - at);
      map.remove();
      return after;
    };
    const still = await drag({ reduceMotion: true });
    const glided = await drag({});
    window.matchMedia = origMatch;
    Element.prototype.setPointerCapture = origSet;
    Element.prototype.hasPointerCapture = origHas;
    return { calmTrue, calmFalse, calmOff, follow, noRespect, still, glided };
  }, style);
  assert.deepEqual([got.calmTrue.moving, Math.round(got.calmTrue.zoom), Math.round(got.calmTrue.lng)], [false, 6, 40]);
  assert.deepEqual([got.calmFalse.moving, got.calmOff.moving, got.follow.moving, got.noRespect.moving], [true, true, false, true]);
  assert.equal(got.still, 0);
  assert.ok(got.glided > 0.1, `expected a glide, got ${got.glided}`);
});

test("maxCanvasSize limits each side of the canvas and is validated", async () => {
  const got = await browser.run(({ Map }, style) => {
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 200px; height: 100px";
    const sizes = async (options) => {
      const map = new Map({ container, style, pixelRatio: 3, ...options });
      const { width, height } = map.getCanvas();
      map.remove();
      return [width, height];
    };
    return (async () => {
      const width = await sizes({ maxCanvasSize: [300, 200] });
      const height = await sizes({ maxCanvasSize: [1000, 120] });
      const errors = [];
      for (const bad of [[0, 10], [10], [Infinity, 10], [10, -5]]) {
        try { await sizes({ maxCanvasSize: bad }); } catch (error) { errors.push(error.message); }
      }
      return { width, height, errors };
    })();
  }, style);
  assert.deepEqual(got.width, [300, 150]);
  assert.deepEqual(got.height, [240, 120]);
  assert.equal(got.errors.length, 4);
  assert.match(got.errors[0], /maxCanvasSize must be an array of two positive numbers/);
});

test("canvasContextAttributes reaches WebGL and takes precedence over older options", async () => {
  const got = await browser.run(({ Map }, style) => {
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 100px; height: 100px";
    const orig = HTMLCanvasElement.prototype.getContext;
    const seen = [];
    HTMLCanvasElement.prototype.getContext = function (type, attrs) {
      if (type === "webgl2") seen.push({ ...attrs });
      return orig.call(this, type, attrs);
    };
    try {
      const one = new Map({ container, style, antialias: true, preserveDrawingBuffer: true, failIfMajorPerformanceCaveat: true, canvasContextAttributes: { antialias: false, desynchronized: true, powerPreference: "low-power" } });
      one.remove();
      const two = new Map({ container, style, antialias: true, failIfMajorPerformanceCaveat: false, canvasContextAttributes: { depth: false, stencil: false, failIfMajorPerformanceCaveat: true } });
      two.remove();
      return seen.slice(0, 2);
    } finally {
      HTMLCanvasElement.prototype.getContext = orig;
    }
  }, style);
  assert.deepEqual(
    [got[0].antialias, got[0].preserveDrawingBuffer, got[0].failIfMajorPerformanceCaveat, got[0].desynchronized, got[0].powerPreference, got[0].depth, got[0].stencil],
    [false, true, true, true, "low-power", true, true],
  );
  assert.deepEqual(
    [got[1].antialias, got[1].depth, got[1].stencil, got[1].failIfMajorPerformanceCaveat],
    [true, false, false, true],
  );
});

test("transformConstrain limits jumpTo and drag, and setTransformConstrain removes it", async () => {
  const got = await browser.run(async ({ Map, LngLat }, style) => {
    Element.prototype.setPointerCapture = () => {};
    Element.prototype.hasPointerCapture = () => true;
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 400px; height: 300px";
    const constrain = (lngLat, zoom) => ({
      center: new LngLat(Math.max(10, Math.min(12, lngLat.lng)), Math.max(20, Math.min(30, lngLat.lat))),
      zoom: Math.min(zoom, 5),
    });
    const map = new Map({ container, style, center: [11, 21], zoom: 4, transformConstrain: constrain });
    await map.once("idle");
    map.jumpTo({ center: [50, 60], zoom: 9 });
    const jumped = [map.getCenter().lng, map.getCenter().lat, map.getZoom()];
    map.jumpTo({ center: [11, 21], zoom: 4 });
    const canvas = map.getCanvas();
    const frame = () => new Promise(requestAnimationFrame);
    canvas.dispatchEvent(new PointerEvent("pointerdown", { pointerId: 1, pointerType: "mouse", clientX: 200, clientY: 150, bubbles: true }));
    canvas.dispatchEvent(new PointerEvent("pointermove", { pointerId: 1, pointerType: "mouse", clientX: 190, clientY: 150, bubbles: true }));
    canvas.dispatchEvent(new PointerEvent("pointermove", { pointerId: 1, pointerType: "mouse", clientX: 50, clientY: 150, bubbles: true }));
    await frame();
    canvas.dispatchEvent(new PointerEvent("pointercancel", { pointerId: 1, pointerType: "mouse", clientX: 50, clientY: 150, bubbles: true }));
    await frame();
    const dragged = [Math.round(map.getCenter().lng * 1e6) / 1e6, map.getCenter().lat];
    map.setTransformConstrain(null);
    map.jumpTo({ center: [50, 60], zoom: 9 });
    const free = [map.getCenter().lng, map.getCenter().lat, map.getZoom()];
    const errors = [];
    try { map.setTransformConstrain(42); } catch (error) { errors.push(error.message); }
    map.remove();
    return { jumped, dragged, free, errors };
  }, style);
  assert.deepEqual(got.jumped.map((n) => Math.round(n * 1e6) / 1e6), [12, 30, 5]);
  assert.deepEqual(got.dragged.map((n) => Math.round(n * 1e6) / 1e6), [12, 21]);
  assert.deepEqual(got.free.map((n) => Math.round(n * 1e6) / 1e6), [50, 60, 9]);
  assert.match(got.errors[0], /transformConstrain must be a function or null/);
});

test("transformCameraUpdate adjusts the camera after camera changes", async () => {
  const got = await browser.run(({ Map }, style) => {
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 400px; height: 300px";
    const map = new Map({ container, style, center: [0, 0], zoom: 4 });
    map.setTransformCameraUpdate(({ zoom }) => ({ zoom: zoom + 1 }));
    map.jumpTo({ zoom: 2 });
    const jumped = map.getZoom();
    map.easeTo({ zoom: 2, duration: 0 });
    const eased = map.getZoom();
    map.setTransformCameraUpdate(() => ({}));
    map.jumpTo({ zoom: 2 });
    const plain = map.getZoom();
    const errors = [];
    try { map.setTransformCameraUpdate("no"); } catch (error) { errors.push(error.message); }
    map.remove();
    return { jumped, eased, plain, errors };
  }, style);
  assert.deepEqual([got.jumped, got.eased, got.plain], [3, 3, 2]);
  assert.match(got.errors[0], /transformCameraUpdate must be a function or null/);
});

test("validateStyle false warns once, and the quiet tuning options do not warn", async () => {
  const got = await browser.run(({ Map }, style) => {
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 100px; height: 100px";
    const warnings = [];
    const orig = console.warn;
    console.warn = (...args) => warnings.push(args.join(" "));
    try {
      const quiet = new Map({ container, style, maxTileCacheSize: 10, maxTileCacheZoomLevels: 4, cancelPendingTileRequestsWhileZooming: false, zoomLevelsToOverscale: 2 });
      quiet.remove();
      const none = warnings.length;
      const skipped = new Map({ container, style, validateStyle: false });
      skipped.remove();
      return { none, forFalse: warnings.slice(none) };
    } finally {
      console.warn = orig;
    }
  }, style);
  assert.equal(got.none, 0);
  assert.equal(got.forFalse.length, 1);
  assert.match(got.forFalse[0], /validateStyle: false/);
});
