import assert from "node:assert/strict";
import { after, test } from "node:test";
import { openBrowser } from "../tests/browser/open_browser.js";

const browser = await openBrowser();
after(() => browser.close());

/** Runs in the page: makes a map, does what `steps` say, and tells where the map went and what was on the screen after each. */
async function use({ Map }, { options, steps }) {
  Element.prototype.setPointerCapture = () => {};
  Element.prototype.hasPointerCapture = () => true;
  const container = document.body.appendChild(document.createElement("div"));
  container.style.cssText = "width: 400px; height: 300px";
  const map = new Map({ container, center: [0, 0], zoom: 4, cooperativeGestures: true, ...options });
  const holder = map.getCanvasContainer();
  const prevented = [];
  map.on("cooperativegestureprevented", ({ gestureType }) => prevented.push(gestureType));
  const seen = [];
  const fingers = (count) => Array.from({ length: count }, (_, identifier) => new Touch({ identifier, target: holder, clientX: 1, clientY: 1 }));
  for (const [name, ...given] of steps) {
    const about = { bubbles: true, cancelable: true };
    let event;
    if (name === "wheel") event = new WheelEvent("wheel", { ...about, deltaY: -300, clientX: 200, clientY: 150, ...given[0] });
    else if (name === "touchmove") event = new TouchEvent("touchmove", { ...about, touches: fingers(given[0]) });
    else if (name === "switch") map.cooperativeGestures[given[0]]();
    else event = new PointerEvent(name, { ...about, pointerId: given[0], clientX: given[1], clientY: given[2], pointerType: "touch" });
    if (event) holder.dispatchEvent(event);
    await new Promise(requestAnimationFrame);
    while (map.isMoving() && name === "wheel") await new Promise(requestAnimationFrame);
    seen.push({ lng: Math.round(map.getCenter().lng * 100) / 100, zoom: Math.round(map.getZoom() * 100) / 100, kept: event?.defaultPrevented,
      says: container.querySelector(".mapboxgl-show")?.textContent, action: holder.style.touchAction });
  }
  map.remove();
  return { seen, prevented };
}

test("the wheel belongs to the page without the key", async () => {
  const { seen, prevented } = await browser.run(use, { steps: [["wheel"], ["wheel", { ctrlKey: true }], ["switch", "disable"], ["wheel"]] });
  assert.deepEqual(seen.map(({ kept }) => kept), [false, true, undefined, true]);
  assert.match(seen[0].says, /scroll to zoom/);
  assert.equal(seen[0].zoom, 4);
  assert.ok(seen[1].zoom > 4 && seen[3].zoom > seen[1].zoom);
  assert.deepEqual([seen[0].action, seen[2].action, seen[2].says], ["pan-x pan-y", "none", undefined]);
  assert.deepEqual(prevented, ["wheel_zoom"]);
});

test("one finger belongs to the page, and two move the map", async () => {
  const { seen, prevented } = await browser.run(use, { options: { locale: { "TouchPanBlocker.Message": "Zwei Finger" } }, steps: [
    ["pointerdown", 1, 100, 100], ["pointermove", 1, 150, 100], ["touchmove", 1], ["pointerdown", 2, 200, 150], ["pointermove", 1, 180, 100], ["pointermove", 2, 230, 150], ["touchmove", 2]] });
  assert.deepEqual([seen[1].lng, seen[2].says, seen[2].kept, seen[2].lng], [0, "Zwei Finger", false, 0]);
  assert.ok(seen[5].lng < 0);
  assert.equal(seen[6].kept, true);
  assert.deepEqual(prevented, ["touch_pan"]);
});
