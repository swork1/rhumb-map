import assert from "node:assert/strict";
import { after, test } from "node:test";
import { openBrowser } from "../tests/browser/open_browser.js";

const browser = await openBrowser();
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
  for (const type of ["movestart", "zoomstart", "dragstart", "move", "zoom", "drag", "dragend", "zoomend", "moveend"]) {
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
  map.remove();
  return { lng, lat, zoom, heard, moving, kept };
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
