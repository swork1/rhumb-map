import assert from "node:assert/strict";
import { after, test } from "node:test";
import { readFileSync } from "node:fs";
import { openBrowser } from "../tests/browser/open_browser.js";

// `scripts/setup-samples.sh` puts it there.
const [, commit] = /RHUMB_TILE_COMMIT=(\w+)/.exec(readFileSync(new URL("../scripts/pins.sh", import.meta.url), "utf8"));
const island = readFileSync(new URL(`../.cache/samples/${commit}/island.rhumb`, import.meta.url));
const browser = await openBrowser({ files: { "/island.rhumb": island } });
after(() => browser.close());

/** Runs in the page: makes a map, uses it as `given` says, and tells what the page heard and where the map went. */
async function use({ Map }, { options = {}, steps }) {
  // The browser only captures pointers of real fingers.
  const held = new Set();
  Element.prototype.setPointerCapture = (id) => held.add(id);
  Element.prototype.hasPointerCapture = (id) => held.has(id);
  const container = document.body.appendChild(document.createElement("div"));
  container.style.cssText = "width: 400px; height: 300px";
  const style = { version: 8, sources: {}, layers: [{ id: "back", type: "background" }] };
  const map = new Map({ container, style, center: [10, 20], zoom: 4, ...options });
  await map.once("idle");
  const heard = [];
  for (const type of ["movestart", "zoomstart", "rotatestart", "pitchstart", "dragstart", "move", "zoom", "rotate", "pitch", "drag", "dragend", "zoomend", "rotateend", "pitchend", "moveend"]) {
    map.on(type, () => { if (heard.at(-1) !== type) heard.push(type); });
  }
  const canvas = map.getCanvas();
  const frame = () => new Promise(requestAnimationFrame);
  let kept = true;
  for (const [name, x, y, more = {}] of steps) {
    if (name === "frame") await frame();
    else if (name === "wheel") kept = canvas.dispatchEvent(new WheelEvent("wheel", { clientX: x, clientY: y, bubbles: true, cancelable: true, ...more }));
    else canvas.dispatchEvent(new PointerEvent(name, { clientX: x, clientY: y, pointerId: 1, bubbles: true, ...more }));
  }
  const moving = map.isMoving();
  await frame();
  while (map.isMoving()) await frame();
  const { lng, lat } = map.getCenter();
  const zoom = map.getZoom();
  const bearing = map.getBearing();
  const pitch = map.getPitch();
  map.remove();
  return { lng, lat, zoom, bearing, pitch, heard, moving, kept };
}

const drag = [["pointerdown", 200, 150], ["pointermove", 210, 150], ["pointermove", 310, 150], ["frame"], ["pointermove", 210, 150],
  ["pointermove", 260, 100], ["frame"], ["pointercancel", 260, 100]];

test("a drag moves the map with the finger", async () => {
  const seen = await browser.run(use, { steps: drag });
  // 50 pixels to the right and up, on a world of 8,192 pixels.
  assert.ok(Math.abs(seen.lng - (10 - (50 / 8192) * 360)) < 1e-9, `${seen.lng}`);
  assert.ok(seen.lat < 20);
  assert.equal(seen.zoom, 4);
  assert.equal(seen.moving, true);
  assert.deepEqual(seen.heard, ["movestart", "dragstart", "move", "drag", "move", "drag", "dragend", "moveend"]);
});

test("a page can turn off dragging, the wheel and the zoom of two taps", async () => {
  const taps = [["pointerdown", 200, 150], ["pointerup", 200, 150], ["pointerdown", 200, 150], ["pointerup", 200, 150], ["frame"]];
  const steps = [...drag, ["wheel", 200, 150, { deltaY: -300 }], ...taps];
  const seen = await browser.run(use, { options: { dragPan: false, scrollZoom: false, doubleClickZoom: false }, steps });
  assert.deepEqual([seen.lng, seen.zoom, seen.heard, seen.kept], [10, 4, [], true]);
  const zoomed = await browser.run(use, { steps: taps });
  assert.ok(Math.abs(zoomed.zoom - 5) < 1e-9, `${zoomed.zoom}`);
});

test("the wheel zooms around the mouse, and the page does not scroll", async () => {
  const seen = await browser.run(use, { steps: [["wheel", 200, 150, { deltaY: -300 }]] });
  assert.ok(Math.abs(seen.zoom - 5) < 1e-6, `${seen.zoom}`);
  assert.ok(Math.abs(seen.lng - 10) < 1e-6 && Math.abs(seen.lat - 20) < 1e-6);
  assert.equal(seen.kept, false);
  assert.equal(seen.heard[0], "movestart");
  assert.equal(seen.heard.at(-1), "moveend");
});

test("two fingers zoom, up to the limit of the map", async () => {
  const second = { pointerId: 2, pointerType: "touch" };
  const steps = [["pointerdown", 150, 150], ["pointerdown", 250, 150, second], ["pointermove", 350, 150, second],
    ["pointercancel", 350, 150, second], ["pointercancel", 150, 150]];
  const free = await browser.run(use, { steps });
  assert.ok(Math.abs(free.zoom - 5) < 1e-9, `${free.zoom}`);
  const limited = await browser.run(use, { steps, options: { maxZoom: 4.5 } });
  assert.equal(limited.zoom, 4.5);
});

test("a map that is not interactive stays where it is", async () => {
  const seen = await browser.run(use, { steps: [...drag, ["wheel", 200, 150, { deltaY: -300 }]], options: { interactive: false } });
  assert.deepEqual([seen.heard, seen.zoom, seen.kept], [[], 4, true]);
});

test("jumpTo goes there at once", async () => {
  const seen = await browser.run(async ({ Map, LngLat }) => {
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 400px; height: 300px";
    const map = new Map({ container, center: { lon: 1, lat: 2 }, zoom: 3 });
    const before = [...map.getCenter().toArray(), map.getZoom()];
    const heard = [];
    for (const type of ["movestart", "move", "zoomend", "moveend"]) map.on(type, () => heard.push(type));
    map.jumpTo({ center: new LngLat(-20, 30), zoom: 6 });
    const there = [...map.getCenter().toArray(), map.getZoom()];
    map.setZoom(7).setCenter([5, 6]);
    const last = [...map.getCenter().toArray(), map.getZoom()];
    map.on("movestart", () => map.remove());
    map.setZoom(1);
    return { before, there, last, heard };
  });
  const round = (list) => list.map((n) => Math.round(n * 1e9) / 1e9);
  assert.deepEqual(round(seen.before), [1, 2, 3]);
  assert.deepEqual(round(seen.there), [-20, 30, 6]);
  assert.deepEqual(round(seen.last), [5, 6, 7]);
  assert.deepEqual(seen.heard.slice(0, 4), ["movestart", "move", "zoomend", "moveend"]);
});

test("zooming shows the tiles that are here until the right ones come", async () => {
  const seen = await browser.run(async ({ Map }) => {
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 256px; height: 256px";
    const land = { id: "land", type: "fill", source: "map", "source-layer": "land", paint: { "fill-color": "red" } };
    const style = { version: 8, sources: { map: { type: "vector", url: "/island.rhumb" } }, layers: [land] };
    const map = new Map({ container, style, center: [-61.875, 27.7], zoom: 1, preserveDrawingBuffer: true });
    await map.once("idle");
    const { fetch } = window;
    const waiting = [];
    window.fetch = (...given) => new Promise((resolve) => waiting.push(() => resolve(fetch(...given))));
    const red = async (zoom, event) => {
      map.setZoom(zoom);
      await map.once(event);
      const gl = map.getCanvas().getContext("webgl2");
      const pixels = new Uint8Array(4 * 256 * 256);
      gl.readPixels(0, 0, 256, 256, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      return pixels.filter((part, i) => i % 4 === 0 && part === 255).length / (256 * 256);
    };
    const early = await red(3, "render");
    const loaded = map.loaded();
    const asked = waiting.length;
    window.fetch = fetch;
    waiting.forEach((go) => go());
    const late = await red(3, "idle");
    map.remove();
    return { early, late, loaded, asked };
  });
  assert.ok(seen.asked > 0, "nothing had to be downloaded");
  assert.equal(seen.loaded, false);
  assert.ok(seen.late > 0.05, `${seen.late}`);
  assert.ok(Math.abs(seen.early - seen.late) < 0.05, `${seen.early} and then ${seen.late}`);
});

const turn = (to) => [["pointerdown", 100, 150, { button: 2, pointerType: "mouse" }], ["pointermove", 110, 150], ["pointermove", to, 150], ["frame"], ["pointerup", to, 150]];

test("the right mouse button turns the map around its middle", async () => {
  const seen = await browser.run(use, { steps: turn(160) });
  assert.equal(Math.round(seen.bearing), 40);
  assert.ok(Math.abs(seen.lng - 10) < 1e-9 && Math.abs(seen.lat - 20) < 1e-9 && seen.zoom === 4);
  assert.deepEqual(seen.heard, ["movestart", "rotatestart", "move", "rotate", "rotateend", "moveend"]);
  const off = await browser.run(use, { steps: turn(160), options: { dragRotate: false } });
  assert.deepEqual([off.bearing, off.heard], [0, []]);
});

test("a map that is let go close to north goes there", async () => {
  assert.equal((await browser.run(use, { steps: turn(115) })).bearing, 0);
  assert.equal(Math.round((await browser.run(use, { steps: turn(115), options: { bearingSnap: 0 } })).bearing), 4);
});

test("two fingers turn the map around the middle between them", async () => {
  const two = [["pointerdown", 100, 150], ["pointerdown", 300, 150, { pointerId: 2 }],
    ...Array.from({ length: 30 }, (_, i) => {
      const angle = ((i + 1) * 3 * Math.PI) / 180;
      const [x, y] = [100 * Math.cos(angle), 100 * Math.sin(angle)];
      return [["pointermove", 200 - x, 150 - y], ["pointermove", 200 + x, 150 + y, { pointerId: 2 }]];
    }).flat(), ["frame"], ["pointercancel", 100, 50], ["pointercancel", 300, 250, { pointerId: 2 }]];
  const seen = await browser.run(use, { steps: two });
  assert.ok(seen.bearing < -75 && seen.bearing > -85, `${seen.bearing}`);
  assert.ok(Math.abs(seen.lng - 10) < 0.1 && Math.abs(seen.zoom - 4) < 0.01);
  assert.equal((await browser.run(use, { steps: two, options: { touchZoomRotate: false } })).bearing, 0);
});

test("time can be frozen in the middle of a movement", async () => {
  const seen = await browser.run(async ({ Map, now, setNow, restoreNow, isTimeFrozen }) => {
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 400px; height: 300px";
    const map = new Map({ container, style: { version: 8, sources: {}, layers: [{ id: "back", type: "background" }] }, center: [0, 0], zoom: 2 });
    await map.once("idle");
    const frame = () => new Promise(requestAnimationFrame);
    map.easeTo({ center: [20, 0], duration: 1000 });
    for (let i = 0; i < 30 && map.getCenter().lng === 0; i++) await frame();
    const moved = map.getCenter().lng;
    setNow(now());
    await frame();
    const frozen = [map.getCenter().lng];
    for (let i = 0; i < 4; i++) { await frame(); frozen.push(map.getCenter().lng); }
    const stopped = isTimeFrozen();
    restoreNow();
    while (map.isMoving()) await frame();
    const finished = map.getCenter().lng;
    const running = !isTimeFrozen();
    map.remove();
    return { moved, frozen, stopped, finished, running };
  });
  assert.ok(seen.moved > 0 && seen.moved < 20, `${seen.moved}`);
  assert.ok(seen.frozen.every((lng) => Math.abs(lng - seen.frozen[0]) < 1e-9), `${seen.frozen}`);
  assert.equal(seen.stopped, true);
  assert.ok(Math.abs(seen.finished - 20) < 1e-6, `${seen.finished}`);
  assert.equal(seen.running, true);
});

test("the right mouse button and two fingers tilt the map", async () => {
  const mouse = [["pointerdown", 100, 150, { button: 2, pointerType: "mouse" }], ["pointermove", 100, 140], ["pointermove", 100, 80], ["frame"], ["pointerup", 100, 80]];
  const seen = await browser.run(use, { steps: mouse });
  assert.deepEqual([seen.pitch, seen.bearing, Math.round(seen.lng * 1e6) / 1e6], [30, 0, 10]);
  assert.ok(seen.heard.includes("pitchstart") && seen.heard.includes("pitch") && seen.heard.at(-2) === "pitchend" && !seen.heard.includes("dragstart"));
  assert.equal((await browser.run(use, { steps: mouse, options: { pitchWithRotate: false } })).pitch, 0);
  const two = [["pointerdown", 100, 200], ["pointerdown", 200, 200, { pointerId: 2 }],
    ...Array.from({ length: 50 }, (_, i) => [["pointermove", 100, 199 - i], ["pointermove", 200, 199 - i, { pointerId: 2 }]]).flat(), ["frame"],
    ["pointerup", 100, 150], ["pointerup", 200, 150, { pointerId: 2 }]];
  const fingers = await browser.run(use, { steps: two });
  assert.ok(fingers.pitch > 20 && fingers.pitch <= 25 && Math.abs(fingers.zoom - 4) < 0.001, `${fingers.pitch} ${fingers.zoom}`);
  assert.equal((await browser.run(use, { steps: two, options: { touchPitch: false } })).pitch, 0);
});
