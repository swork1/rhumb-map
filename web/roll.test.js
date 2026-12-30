import assert from "node:assert/strict";
import { after, test } from "node:test";
import { openBrowser } from "../tests/browser/open_browser.js";

const browser = await openBrowser();
after(() => browser.close());

test("a map rolls, says so, and finds its places again", async () => {
  const seen = await browser.run(async ({ Map }) => {
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 300px; height: 200px";
    const map = new Map({ container, attributionControl: false, center: [10, 20], zoom: 4, pitch: 40, roll: 170, style: { version: 8, sources: {}, layers: [] } });
    await map.once("load");
    const start = map.getRoll();
    const events = [];
    for (const name of ["rollstart", "roll", "rollend", "rotate", "pitch", "zoom"]) map.on(name, () => { if (events.at(-1) !== name) events.push(name); });
    const spot = map.project([12, 21]), back = map.unproject(spot);
    map.setRoll(0);
    const flat = map.project([12, 21]);
    map.setRoll(170);
    map.easeTo({ roll: -170, duration: 200 });
    const halfway = await new Promise((done) => map.on("roll", () => { if (Math.abs(map.getRoll()) > 172) done(Math.abs(map.getRoll())); }));
    await map.once("moveend");
    const end = map.getRoll();
    map.remove();
    return { start, back: [back.lng, back.lat], moved: Math.hypot(spot.x - flat.x, spot.y - flat.y), halfway, end, events: [...new Set(events)] };
  });
  assert.equal(seen.start, 170);
  assert.ok(Math.hypot(seen.back[0] - 12, seen.back[1] - 21) < 1e-6, `${seen.back}`);
  assert.ok(seen.moved > 10, `${seen.moved}`);
  assert.ok(seen.halfway > 170, `${seen.halfway}`);
  assert.equal(Math.round(((seen.end % 360) + 360) % 360), 190);
  assert.deepEqual(seen.events, ["rollstart", "roll", "rollend"]);
});

test("Ctrl and the right button roll the map only when rollEnabled says so", async () => {
  const seen = await browser.run(async ({ Map }) => {
    const rolled = [];
    for (const rollEnabled of [true, false]) {
      const container = document.body.appendChild(document.createElement("div"));
      container.style.cssText = "position: fixed; left: 0; top: 0; width: 200px; height: 200px";
      const map = new Map({ container, attributionControl: false, center: [0, 0], zoom: 2, rollEnabled, style: { version: 8, sources: {}, layers: [] } });
      await map.once("load");
      const holder = map.getCanvas();
      // The browser only captures pointers that are really there.
      Element.prototype.setPointerCapture = () => {};
      Element.prototype.hasPointerCapture = () => true;
      const send = (type, x) => holder.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 1, pointerType: "mouse", button: 2, buttons: 2, ctrlKey: true, clientX: x, clientY: 150 }));
      send("pointerdown", 50);
      for (const x of [60, 80, 100]) send("pointermove", x);
      send("pointerup", 100);
      await new Promise(requestAnimationFrame);
      rolled.push([map.getRoll() !== 0, map.getBearing() !== 0]);
      map.remove();
    }
    return rolled;
  });
  assert.deepEqual(seen, [[true, false], [false, true]]);
});
