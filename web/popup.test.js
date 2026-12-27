import assert from "node:assert/strict";
import { after, test } from "node:test";
import { openBrowser } from "../tests/browser/open_browser.js";

const browser = await openBrowser({});
after(() => browser.close());

/** Runs in the page: a map of 400 by 300 pixels, and `act` is the code of a test. */
async function use(rhumb, act) {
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
  const click = () => map.getCanvas().dispatchEvent(new MouseEvent("click", { clientX: 5, clientY: 5, bubbles: true }));
  // How far the tip is from a point of the map.
  const tip = (popup) => {
    const { left, right, top, bottom } = popup.getElement().getBoundingClientRect();
    return { left, right, top, bottom, x: (left + right) / 2, y: (top + bottom) / 2 };
  };
  const anchor = (popup) => /-anchor-([\w-]+)/.exec(popup.getElement().className)[1];
  const result = await (0, eval)(`(${act})`)({ ...rhumb, map, click, tip, anchor });
  map.remove();
  return result;
}
const run = (act) => browser.run(use, act.toString());

test("a popup points at its place, also after the map moved", async () => {
  const seen = await run(({ map, Popup, tip }) => {
    const popup = new Popup().setLngLat([10, 20]).setText("<b>Hello</b>").addTo(map);
    const first = tip(popup);
    map.setCenter(map.unproject([150, 100]));
    const second = tip(popup);
    return { first, second, text: popup.getElement().textContent, bold: popup.getElement().querySelector("b") === null };
  });
  const near = (a, b) => assert.ok(Math.abs(a - b) <= 1, `${a} is not ${b}`);
  near(seen.first.x, 200);
  near(seen.first.bottom, 150);
  near(seen.second.x, 250);
  near(seen.second.bottom, 200);
  assert.deepEqual([seen.text, seen.bold], ["<b>Hello</b>×", true]);
});

test("a popup stays in the map, and keeps away from its place as far as it should", async () => {
  const seen = await run(({ map, Popup, tip, anchor }) => {
    const popup = new Popup({ offset: 10 }).setHTML("<div style='width: 100px; height: 60px'></div>").setLngLat([10, 20]).addTo(map);
    const all = [];
    for (const [x, y] of [[200, 150], [200, 20], [10, 150], [390, 150], [10, 10], [390, 10]]) {
      popup.setLngLat(map.unproject([x, y]));
      const { left, right, top, bottom } = tip(popup);
      all.push([anchor(popup), left >= 0 && right <= 400 && top >= 0 && bottom <= 300]);
    }
    popup.setLngLat(map.unproject([200, 150]));
    const far = [150 - tip(popup).bottom];
    popup.setOffset([0, -30]);
    far.push(150 - tip(popup).bottom);
    popup.setOffset({ bottom: { x: 0, y: -5 } });
    far.push(150 - tip(popup).bottom);
    // On the other side of the world, it goes to the copy that can be seen.
    map.jumpTo({ center: [-179, 0], zoom: 4 });
    popup.setLngLat([179, 0]);
    return { all, far: far.map(Math.round), x: Math.round(tip(popup).x) };
  });
  assert.deepEqual(seen.all, [["bottom", true], ["top", true], ["bottom-left", true], ["bottom-right", true], ["top-left", true], ["top-right", true]]);
  assert.deepEqual(seen.far, [10, 30, 5]);
  assert.ok(seen.x > 100 && seen.x < 200, `${seen.x}`);
});

test("a popup closes with its button, a click on the map, a move or the map, if it should", async () => {
  const seen = await run(({ map, click, Popup }) => {
    const heard = [];
    const open = (name, options) => {
      const popup = new Popup(options).setLngLat([10, 20]).setHTML("<a href='#x'>link</a>").addTo(map);
      return popup.on("close", ({ target }) => heard.push([name, target === popup, popup.isOpen()]));
    };
    const focused = [];
    const button = open("button");
    focused.push(document.activeElement.textContent);
    button.getElement().querySelector("button").click();
    open("click");
    const stays = open("stays", { closeOnClick: false, closeButton: false, focusAfterOpen: false });
    focused.push(document.activeElement.textContent, stays.getElement().querySelector("button"));
    // One that opens because of a click stays.
    map.once("click", () => open("new"));
    click();
    const before = stays.isOpen();
    open("move", { closeOnMove: true });
    map.setZoom(5);
    map.remove();
    return { heard, focused, before, left: document.querySelectorAll(".mapboxgl-popup").length };
  });
  assert.deepEqual(seen.heard, ["button", "click", "move", "stays", "new"].map((name) => [name, true, false]));
  assert.deepEqual(seen.focused, ["link", "link", null]);
  assert.equal(seen.before, true);
  assert.equal(seen.left, 0);
});

test("a popup can follow the mouse, and has the names that a page gives it", async () => {
  const seen = await run(({ map, Popup, tip }) => {
    const popup = new Popup({ className: "one two", maxWidth: "99px" }).setText("x").trackPointer().addTo(map);
    const hidden = popup.getElement().offsetWidth === 0;
    const move = (x) => map.getCanvas().dispatchEvent(new MouseEvent("mousemove", { clientX: x, clientY: 200, bubbles: true }));
    move(120);
    const at = tip(popup);
    popup.setLngLat([10, 20]);
    move(300);
    popup.addClassName("three");
    popup.removeClassName("one");
    return { hidden, at: [Math.round(at.x), Math.round(at.bottom)], x: Math.round(tip(popup).x), names: [...popup.getElement().classList].slice(0, 3), width: popup.getMaxWidth(),
      place: popup.getLngLat().toArray() };
  });
  assert.ok(seen.names.includes("two") && !seen.names.includes("one"));
  assert.deepEqual({ ...seen, names: 0 }, { hidden: true, at: [120, 200], x: 200, names: 0, width: "99px", place: [10, 20] });
});
