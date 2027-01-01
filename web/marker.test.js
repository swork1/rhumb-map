import assert from "node:assert/strict";
import { after, test } from "node:test";
import { openBrowser } from "../tests/browser/open_browser.js";

const browser = await openBrowser({});
after(() => browser.close());

/** Runs in the page: a map of 400 by 300 pixels, and `act` is the code of a test. */
async function use(rhumb, act) {
  // The browser only captures pointers of real fingers.
  const held = new Set();
  Element.prototype.setPointerCapture = (id) => held.add(id);
  Element.prototype.hasPointerCapture = (id) => held.has(id);
  if (!document.querySelector("link")) {
    const looks = document.createElement("link");
    Object.assign(looks, { rel: "stylesheet", href: "/web/rhumb-map.css" });
    const ready = new Promise((resolve) => looks.addEventListener("load", resolve));
    document.head.append(looks);
    await ready;
  }
  const container = document.body.appendChild(document.createElement("div"));
  container.style.cssText = "width: 400px; height: 300px";
  const map = new rhumb.Map({ container, center: [10, 20], zoom: 4 });
  const at = (thing) => { const { left, right, top, bottom } = thing.getElement().getBoundingClientRect(); return [(left + right) / 2, top, bottom].map(Math.round); };
  const pointer = (thing, type, x, y) => thing.getElement().dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, pointerId: 1, bubbles: true }));
  const click = (target, x, y) => {
    for (const type of ["mousedown", "mouseup", "click"]) target.dispatchEvent(new MouseEvent(type, { clientX: x, clientY: y, bubbles: true }));
  };
  const result = await (0, eval)(`(${act})`)({ ...rhumb, map, at, pointer, click });
  map.remove();
  return result;
}
const run = (act) => browser.run(use, act.toString());

test("a pin has its tip at its place, and an element its middle", async () => {
  const seen = await run(({ map, at, Marker }) => {
    const pin = new Marker({ color: "red", scale: 2, className: "one two" }).setLngLat([10, 20]).addTo(map);
    const own = document.createElement("div");
    own.style.cssText = "width: 20px; height: 10px";
    const mine = new Marker(own, { offset: [5, 0] }).setLngLat([10, 20]).addTo(map);
    const seen = [at(pin), at(mine)];
    map.setCenter(map.unproject([150, 100]));
    seen.push(at(pin), at(mine));
    mine.setOffset({ x: 0, y: 10 }).setRotation(90);
    seen.push(at(mine));
    // It goes to the copy of the world that can be seen.
    map.jumpTo({ center: [-179, 0] });
    pin.setLngLat([179, 0]);
    seen.push(at(pin)[0] > 100 && at(pin)[0] < 200);
    const names = ["one", "two"].every((name) => pin.getElement().classList.contains(name));
    pin.remove();
    map.remove();
    return { seen, names, color: getComputedStyle(pin.getElement().querySelector("path")).fill, left: document.querySelectorAll(".mapboxgl-marker").length };
  });
  assert.deepEqual(seen.seen, [[200, 78, 150], [205, 145, 155], [250, 128, 200], [255, 195, 205], [250, 200, 220], true]);
  assert.deepEqual([seen.names, seen.left], [true, 0]);
});

test("a click on a marker opens and closes its popup, which moves with it", async () => {
  const seen = await run(({ map, at, click, Marker, Popup }) => {
    const popup = new Popup().setText("Hello");
    const marker = new Marker().setLngLat([10, 20]).setPopup(popup).addTo(map);
    const target = marker.getElement();
    const seen = [popup.isOpen()];
    click(target, 200, 140);
    seen.push(popup.isOpen(), at(popup)[2]);
    marker.setLngLat(map.unproject([220, 160]));
    seen.push(at(popup)[0], at(popup)[2]);
    click(target, 220, 150);
    seen.push(popup.isOpen());
    target.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
    seen.push(popup.isOpen());
    click(map.getCanvas(), 10, 10);
    seen.push(popup.isOpen());
    marker.togglePopup().remove();
    seen.push(popup.isOpen());
    return seen;
  });
  assert.deepEqual(seen, [false, true, 114, 220, 124, false, true, false, false]);
});

test("a marker can be dragged, and the map stays", async () => {
  const seen = await run(({ map, at, pointer, Marker }) => {
    const heard = [];
    const marker = new Marker({ draggable: true }).setLngLat([10, 20]).addTo(map);
    for (const type of ["dragstart", "drag", "dragend"]) marker.on(type, ({ target }) => heard.push([type, target === marker]));
    const drag = () => {
      pointer(marker, "pointerdown", 205, 140);
      pointer(marker, "pointermove", 206, 141);
      pointer(marker, "pointermove", 255, 170);
      pointer(marker, "pointerup", 255, 170);
      pointer(marker, "pointermove", 300, 200);
    };
    drag();
    const seen = [at(marker)[0], at(marker)[2], map.isMoving(), Math.round(map.getCenter().lng)];
    marker.setDraggable(false);
    marker.setLngLat([10, 20]);
    drag();
    return { heard, seen: [...seen, at(marker)[0]] };
  });
  assert.deepEqual(seen.heard, [["dragstart", true], ["drag", true], ["dragend", true]]);
  // Without a drag of its own, it lets the map have it, which the next drawing shows.
  assert.deepEqual(seen.seen, [250, 180, false, 10, 200]);
});

test("a marker lies flat on tilted ground only when its pitch alignment says so", async () => {
  const seen = await run(({ map, Marker }) => {
    const flat = new Marker({ pitchAlignment: "map" }).setLngLat([10, 20]).addTo(map);
    const turned = new Marker({ rotationAlignment: "map" }).setLngLat([10, 20]).addTo(map);
    const view = new Marker({ pitchAlignment: "viewport" }).setLngLat([10, 20]).addTo(map);
    const computed = (marker) => getComputedStyle(marker.getElement()).transform;
    map.setPitch(60);
    map.setBearing(30);
    const tilted = [computed(flat), computed(turned), computed(view)];
    const align = [flat.getPitchAlignment(), turned.getPitchAlignment(), view.getPitchAlignment()];
    flat.setPitchAlignment("viewport");
    view.setPitchAlignment("map");
    const changed = [computed(flat), computed(view), flat.getPitchAlignment()];
    map.setPitch(0);
    const level = [computed(turned), view.getElement().style.transform];
    return { tilted, align, changed, level, style: view.getElement().style.transform };
  });
  assert.ok(seen.tilted[0].includes("matrix3d"), seen.tilted[0]);
  assert.ok(seen.tilted[1].includes("matrix3d"), seen.tilted[1]);
  assert.ok(!seen.tilted[2].includes("matrix3d"), seen.tilted[2]);
  assert.deepEqual(seen.align, ["map", "map", "viewport"]);
  assert.ok(!seen.changed[0].includes("matrix3d"), seen.changed[0]);
  assert.ok(seen.changed[1].includes("matrix3d"), seen.changed[1]);
  assert.equal(seen.changed[2], "viewport");
  assert.ok(!seen.level[0].includes("matrix3d"), seen.level[0]);
  assert.equal(seen.level[1], "translate(-50%, -100%) translate(200px, 150px)");
});

test("a marker and a popup round to whole pixels unless subpixel positioning is on", async () => {
  const seen = await run(({ map, Marker, Popup }) => {
    const place = map.unproject([201.4, 151.6]);
    const marker = new Marker().setLngLat(place).addTo(map);
    const popup = new Popup({ anchor: "bottom" }).setLngLat(place).setText("x").addTo(map);
    const fine = new Marker({ subpixelPositioning: true }).setLngLat(place).addTo(map);
    const finePopup = new Popup({ anchor: "bottom", subpixelPositioning: true }).setLngLat(place).setText("x").addTo(map);
    const at = (one) => /translate\(([-\d.]+)px, ([-\d.]+)px\)/.exec(one.getElement().style.transform).slice(1).map(Number);
    const before = [at(marker), at(popup), at(fine), at(finePopup)];
    marker.setSubpixelPositioning(true);
    popup.setSubpixelPositioning(true);
    const on = [at(marker), at(popup)];
    marker.setSubpixelPositioning(false);
    popup.setSubpixelPositioning(false);
    return { before, on, off: [at(marker), at(popup)] };
  });
  assert.deepEqual(seen.before, [[201, 152], [201, 152], [201.4, 151.6], [201.4, 151.6]]);
  assert.deepEqual(seen.on, [[201.4, 151.6], [201.4, 151.6]]);
  assert.deepEqual(seen.off, [[201, 152], [201, 152]]);
});

test("a marker turns with the map only when it should", async () => {
  const seen = await run(({ map, Marker }) => {
    const marker = new Marker({ rotation: 10 }).setLngLat([10, 20]).addTo(map);
    const angle = () => Number(/rotate\((.*)deg\)/.exec(marker.getElement().style.transform)?.[1] ?? 0);
    map.setBearing(30);
    const seen = [marker.getRotationAlignment(), angle()];
    marker.setRotationAlignment("map");
    seen.push(angle());
    map.setBearing(-60);
    return [...seen, angle()];
  });
  assert.deepEqual(seen, ["auto", 10, -20, 70]);
});
