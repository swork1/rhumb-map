import assert from "node:assert/strict";
import { after, test } from "node:test";
import { openBrowser } from "../tests/browser/open_browser.js";

const browser = await openBrowser();
after(() => browser.close());

/** Runs in the page: `steps` are `["call", "dragPan", "disable", …]`, or what the mouse and the wheel do. Tells how the map is after each. */
async function use({ Map }, { options = {}, steps }) {
  Element.prototype.setPointerCapture = () => {};
  Element.prototype.hasPointerCapture = () => true;
  const container = document.body.appendChild(document.createElement("div"));
  container.style.cssText = "position: absolute; left: 0; top: 0; width: 400px; height: 300px";
  const map = new Map({ container, center: [0, 0], zoom: 4, ...options });
  const canvas = map.getCanvas();
  const seen = [];
  for (const [name, ...given] of steps) {
    if (name === "call") map[given[0]][given[1]](...given.slice(2));
    else if (name === "wheel") canvas.dispatchEvent(new WheelEvent("wheel", { bubbles: true, cancelable: true, clientX: 100, clientY: 50, ...given[0] }));
    else canvas.dispatchEvent(new PointerEvent(name, { pointerId: 1, pointerType: "mouse", bubbles: true, ...given[0] }));
    const active = ["dragPan", "dragRotate", "touchZoomRotate", "touchPitch", "scrollZoom", "doubleClickZoom"].filter((one) => map[one].isActive());
    if (name === "wheel") do await new Promise(requestAnimationFrame); while (map.isMoving());
    const { lng, lat } = map.getCenter();
    seen.push({ active, at: [lng, lat, map.getZoom(), map.getBearing(), map.getPitch()].map((n) => Math.round(n * 100) / 100 + 0) });
  }
  map.remove();
  return seen;
}

const at = (x, y, more) => ({ clientX: x, clientY: y, ...more });

test("the wheel can be slower, and zoom around the middle", async () => {
  const [usual, , slower, , middle] = await browser.run(use, { steps: [["wheel", { deltaY: -150 }], ["call", "scrollZoom", "setWheelZoomRate", 1 / 900], ["wheel", { deltaY: -150 }],
    ["call", "scrollZoom", "enable", { around: "center" }], ["wheel", { deltaY: 150 }]] });
  assert.deepEqual([usual.active, usual.at[2], slower.at[2]], [["scrollZoom"], 4.5, 4.75]);
  assert.notEqual(slower.at[0], usual.at[0]);
  assert.deepEqual([middle.at[0], middle.at[2]], [slower.at[0], 4.5]);
});

test("the mouse can turn without tilting, and tilt without turning, also with another key", async () => {
  const turn = [["pointerdown", at(100, 100, { button: 0, shiftKey: false, altKey: true })], ["pointermove", at(110, 90)], ["pointermove", at(150, 60)], ["pointerup", at(150, 60)]];
  const run = (...calls) => browser.run(use, { options: { pitchRotateKey: "Alt" }, steps: [...calls.map((call) => ["call", "dragRotate", call]), ...turn] });
  const both = await run();
  assert.deepEqual(both[2].active, ["dragRotate"]);
  assert.ok(both.at(-1).at[3] > 0 && both.at(-1).at[4] > 0);
  const flat = (await run("disablePitch")).at(-1).at;
  assert.ok(flat[3] > 0 && flat[4] === 0);
  const straight = (await run("disableRotation")).at(-1).at;
  assert.ok(straight[3] === 0 && straight[4] > 0);
});

test("a drag is active, and small calls of a map answer", async () => {
  const seen = await browser.run(use, { steps: [["pointerdown", at(100, 100)], ["pointermove", at(110, 100)], ["pointermove", at(140, 100)], ["pointercancel", at(140, 100)]] });
  assert.deepEqual(seen.map(({ active }) => active), [[], ["dragPan"], ["dragPan"], []]);
  const small = await browser.run(async ({ Map, version }) => {
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 100px; height: 100px";
    const map = new Map({ container, style: { version: 8, sources: {}, layers: [] } });
    const heard = [];
    for (const type of ["click", "preclick"]) map.on(type, () => heard.push(type));
    await map.once("idle");
    const quiet = map.idle();
    map.repaint = true;
    await map.once("render");
    const again = [map.idle(), map.repaint];
    map.repaint = false;
    await map.once("idle");
    map.getCanvas().click();
    const last = { quiet, again, heard, fade: map.setFadeDuration(50).getFadeDuration(), same: map.version === version, gentle: map.setCooperativeGestures(true).getCooperativeGestures() };
    map.remove();
    return last;
  });
  assert.deepEqual(small, { quiet: true, again: [false, true], heard: ["preclick", "click"], fade: 50, same: true, gentle: true });
});

test("one finger zooms after a tap, until a page turns that off", async () => {
  const finger = (more) => ({ pointerType: "touch", ...more });
  const steps = [["pointerdown", at(100, 100, finger())], ["pointerup", at(100, 100, finger())], ["pointerdown", at(100, 100, finger({ pointerId: 2 }))],
    ["pointermove", at(100, 110, finger({ pointerId: 2 }))], ["pointermove", at(100, 174, finger({ pointerId: 2 }))], ["pointerup", at(100, 174, finger({ pointerId: 2 }))]];
  const on = await browser.run(use, { steps });
  assert.deepEqual([on[4].active, on[4].at], [["touchZoomRotate"], [0, 0, 4.5, 0, 0]]);
  const off = await browser.run(use, { steps: [["call", "touchZoomRotate", "disableTapDragZoom"], ...steps] });
  assert.deepEqual([off[5].active, off[5].at[2]], [["dragPan"], 4]);
});
