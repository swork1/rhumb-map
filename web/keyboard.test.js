import assert from "node:assert/strict";
import { after, test } from "node:test";
import { openBrowser } from "../tests/browser/open_browser.js";

const browser = await openBrowser();
after(() => browser.close());

/** Runs in the page: `steps` are keys to press, or what the mouse does. Tells where the map went and what the page heard. */
async function use({ Map }, { options = {}, off = [], steps }) {
  const container = document.body.appendChild(document.createElement("div"));
  container.style.cssText = "position: absolute; left: 0; top: 0; width: 400px; height: 300px";
  const map = new Map({ container, style: { version: 8, sources: {}, layers: [] }, center: [0, 0], zoom: 4, ...options });
  await map.once("idle");
  for (const [name, method] of off) map[name][method]();
  const heard = [];
  for (const type of ["boxzoomstart", "boxzoomend", "boxzoomcancel", "dragstart", "click"]) map.on(type, () => heard.push(type));
  const canvas = map.getCanvas();
  let boxes = 0;
  const kept = [];
  for (const [name, more] of steps) {
    if (name === "key") kept.push(canvas.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...more })));
    else canvas.dispatchEvent(new PointerEvent(name, { pointerId: 1, pointerType: "mouse", bubbles: true, ...more }));
    boxes = Math.max(boxes, document.querySelectorAll(".mapboxgl-boxzoom").length);
    do await new Promise(requestAnimationFrame); while (map.isMoving());
  }
  const { lng, lat } = map.getCenter();
  const seen = { lng, lat, zoom: map.getZoom(), bearing: map.getBearing(), pitch: map.getPitch(), heard, kept, boxes, left: document.querySelectorAll(".mapboxgl-boxzoom").length };
  map.remove();
  container.remove();
  return seen;
}

const near = (a, b, most = 1e-6) => assert.ok(Math.abs(a - b) < most, `${a} is not ${b}`);
const press = (key, more) => ["key", { key, ...more }];
const box = (from, to) => [["pointerdown", { clientX: from[0], clientY: from[1], shiftKey: true }], ["pointermove", { clientX: to[0], clientY: to[1] }], ["pointerup", { clientX: to[0], clientY: to[1] }]];

test("arrows move the map, and with Shift they turn and tilt it", async () => {
  const moved = await browser.run(use, { steps: [press("ArrowRight"), press("ArrowRight")] });
  near(moved.lng, (200 / 8192) * 360);
  near(moved.lat, 0);
  assert.deepEqual(moved.kept, [false, false]);
  const turned = await browser.run(use, { steps: [press("ArrowRight", { shiftKey: true }), press("ArrowUp", { shiftKey: true })] });
  near(turned.bearing, 15);
  near(turned.pitch, 10);
  near(turned.lng, 0);
});

test("plus and minus zoom, with Shift by two", async () => {
  near((await browser.run(use, { steps: [press("=")] })).zoom, 5);
  near((await browser.run(use, { steps: [press("+", { shiftKey: true })] })).zoom, 6);
  near((await browser.run(use, { steps: [press("-")] })).zoom, 3);
});

test("a page can turn off the keys, or only those that turn the map, and other keys are left alone", async () => {
  const steps = [press("ArrowRight"), press("ArrowRight", { shiftKey: true }), press("a"), press("=", { ctrlKey: true })];
  const still = { lng: 0, bearing: 0, zoom: 4 };
  for (const given of [{ options: { keyboard: false } }, { options: { interactive: false } }, { off: [["keyboard", "disable"]] }]) {
    const { lng, bearing, zoom, kept } = await browser.run(use, { ...given, steps });
    assert.deepEqual({ lng, bearing, zoom }, still, JSON.stringify(given));
    assert.deepEqual(kept, [true, true, true, true]);
  }
  const some = await browser.run(use, { off: [["keyboard", "disableRotation"]], steps });
  assert.equal(some.bearing, 0);
  assert.ok(some.lng > 0);
});

test("a box drawn with Shift and the mouse fills the map", async () => {
  // It is a quarter as wide as the map, and lies to the right of its middle.
  const seen = await browser.run(use, { steps: box([200, 100], [300, 150]) });
  near(seen.zoom, 6);
  near(seen.lng, (50 / 8192) * 360);
  assert.deepEqual(seen.heard, ["boxzoomstart", "boxzoomend"]);
  assert.deepEqual([seen.boxes, seen.left], [1, 0]);
  const turned = await browser.run(use, { options: { bearing: 90 }, steps: box([300, 150], [200, 100]) });
  near(turned.zoom, 6);
  near(turned.bearing, 90);
  // What is to the right is south now.
  near(turned.lng, (-25 / 8192) * -360, 1e-6);
  assert.ok(turned.lat < 0);
});

test("no box without a drag, after Escape, or when a page turns it off", async () => {
  const [down, move, up] = box([200, 100], [300, 150]);
  const given = [
    [{ steps: [down, up] }, []], [{ steps: [down, move, press("Escape"), up] }, ["boxzoomstart", "boxzoomcancel"]],
    [{ options: { boxZoom: false, dragPan: false }, steps: [down, move, up] }, []],
  ];
  // Without a move, the mouse comes up where it went down.
  given[0][0].steps[1] = ["pointerup", { clientX: 200, clientY: 100 }];
  for (const [one, heard] of given) {
    const seen = await browser.run(use, one);
    assert.deepEqual([seen.zoom, seen.lng, seen.heard, seen.left], [4, 0, heard, 0], JSON.stringify(one));
  }
});
