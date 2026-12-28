import assert from "node:assert/strict";
import { after, test } from "node:test";
import { openBrowser } from "../tests/browser/open_browser.js";

const browser = await openBrowser({});
after(() => browser.close());

/** Runs in the page: a map with a circle of 40 pixels in the middle, where 200, 150 is. `act` is the code of a test. */
async function use({ Map }, { act, options = {} }) {
  // The browser only captures pointers of real fingers.
  const held = new Set();
  Element.prototype.setPointerCapture = (id) => held.add(id);
  Element.prototype.hasPointerCapture = (id) => held.has(id);
  const container = document.body.appendChild(document.createElement("div"));
  container.style.cssText = "width: 400px; height: 300px";
  const data = { type: "Feature", properties: { name: "dot" }, geometry: { type: "Point", coordinates: [10, 20] } };
  const style = { version: 8, sources: { dots: { type: "geojson", data } }, layers: [
    { id: "back", type: "background" }, { id: "dots", type: "circle", source: "dots", paint: { "circle-radius": 20 } }] };
  const map = new Map({ container, style, center: [10, 20], zoom: 4, ...options });
  await map.once("idle");
  const canvas = map.getCanvas();
  const mouse = (type, x, y, more) => canvas.dispatchEvent(new MouseEvent(type, { clientX: x, clientY: y, bubbles: true, cancelable: true, ...more }));
  const pointer = (type, x, y) => canvas.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, pointerId: 1, bubbles: true }));
  const click = (x, y) => { pointer("pointerdown", x, y); mouse("mousedown", x, y); pointer("pointerup", x, y); mouse("mouseup", x, y); mouse("click", x, y); };
  const still = async () => { do await new Promise(requestAnimationFrame); while (map.isMoving()); };
  const result = await (0, eval)(`(${act})`)({ map, canvas, mouse, pointer, click, still });
  map.remove();
  mouse("click", 200, 150);
  return result;
}
const run = (act, options) => browser.run(use, { act: act.toString(), options });

test("the page hears of the mouse, and where it is", async () => {
  const seen = await run(({ map, mouse, click }) => {
    const heard = [];
    for (const type of ["mousedown", "mouseup", "click", "dblclick", "mousemove", "contextmenu"]) {
      map.on(type, (event) => heard.push([event.type, event.point.x, event.point.y, event.originalEvent.type]));
    }
    map.once("click", ({ lngLat, target }) => heard.push([Math.round(lngLat.lng), Math.round(lngLat.lat), target === map]));
    click(200, 150);
    mouse("mousemove", 30, 40);
    mouse("contextmenu", 30, 40, { button: 2 });
    // The end of a drag is no click.
    mouse("mousedown", 100, 100);
    mouse("mouseup", 110, 100);
    mouse("click", 110, 100);
    return heard;
  });
  assert.deepEqual(seen, [["mousedown", 200, 150, "mousedown"], ["mouseup", 200, 150, "mouseup"], ["click", 200, 150, "click"], [10, 20, true],
    ["mousemove", 30, 40, "mousemove"], ["contextmenu", 30, 40, "contextmenu"], ["mousedown", 100, 100, "mousedown"], ["mouseup", 110, 100, "mouseup"]]);
});

test("a listener of a layer hears only of its features", async () => {
  const seen = await run(({ map, mouse, click }) => {
    const heard = [];
    const tell = ({ type, features }) => heard.push([type, features?.map((feature) => feature.properties.name).join()]);
    for (const type of ["click", "mouseenter", "mouseleave"]) map.on(type, "dots", tell);
    map.once("click", ["dots", "nothing"], () => heard.push(["once"]));
    map.on("click", "nothing", () => heard.push(["never"]));
    click(100, 100);
    click(205, 150);
    click(205, 150);
    for (const x of [100, 195, 205, 300, 200]) mouse("mousemove", x, 150);
    mouse("mouseout", 200, 150);
    mouse("mouseout", 200, 150);
    map.off("click", "dots", tell).off("mouseenter", ["dots"], tell);
    click(205, 150);
    mouse("mousemove", 200, 150);
    return heard;
  });
  assert.deepEqual(seen, [["click", "dot"], ["once"], ["click", "dot"], ["mouseenter", "dot"], ["mouseleave", null], ["mouseenter", "dot"], ["mouseleave", null]]);
});

test("a listener can keep the map where it is", async () => {
  const act = async ({ map, canvas, mouse, pointer, click, still }) => {
    const press = (type) => { pointer(type, 200, 150); };
    const drag = async () => {
      press("pointerdown");
      mouse("mousedown", 200, 150);
      for (const x of [210, 260]) pointer("pointermove", x, 150);
      pointer("pointercancel", 260, 150);
      await still();
    };
    const twice = async () => { click(200, 150); click(200, 150); mouse("dblclick", 200, 150); await still(); };
    const wheel = async () => { canvas.dispatchEvent(new WheelEvent("wheel", { clientX: 200, clientY: 150, deltaY: -300, bubbles: true, cancelable: true })); await still(); };
    const where = () => [Math.round(map.getCenter().lng), Math.round(map.getZoom() * 100) / 100];
    const stop = (event) => event.preventDefault();
    const seen = [];
    map.on("mousedown", "dots", stop).on("dblclick", stop).on("wheel", stop);
    for (const go of [drag, twice, wheel]) { await go(); seen.push(where()); }
    map.off("mousedown", "dots", stop).off("dblclick", stop).off("wheel", stop);
    for (const go of [drag, twice, wheel]) { await go(); seen.push(where()); }
    return seen;
  };
  const [first, second, third, dragged, zoomed, turned] = await run(act);
  assert.deepEqual([first, second, third], [[10, 4], [10, 4], [10, 4]]);
  assert.ok(dragged[0] < 10 && dragged[1] === 4, `${dragged}`);
  assert.equal(zoomed[1], 5);
  assert.equal(turned[1], 6);
});

test("fingers are told with all their points", async () => {
  const seen = await run(({ map, canvas }) => {
    const heard = [];
    for (const type of ["touchstart", "touchend"]) map.on(type, ({ point, points, lngLats }) => heard.push([type, point, points, lngLats.length]));
    const touch = (identifier, x) => new Touch({ identifier, target: canvas, clientX: x, clientY: 50 });
    const [one, two] = [touch(1, 100), touch(2, 200)];
    canvas.dispatchEvent(new TouchEvent("touchstart", { touches: [one, two], changedTouches: [two], bubbles: true }));
    canvas.dispatchEvent(new TouchEvent("touchend", { touches: [one], changedTouches: [two], bubbles: true }));
    return heard;
  }, { interactive: false });
  assert.deepEqual(seen, [["touchstart", { x: 150, y: 50 }, [{ x: 100, y: 50 }, { x: 200, y: 50 }], 2], ["touchend", { x: 200, y: 50 }, [{ x: 200, y: 50 }], 1]]);
});

test("words can be clicked where they show", async () => {
  const seen = await run(async ({ map, click }) => {
    const heard = [];
    map.addLayer({ id: "names", type: "symbol", source: "dots", layout: { "text-field": "a long name", "text-anchor": "left", "text-size": 20 } });
    map.on("click", "names", ({ features }) => heard.push([features[0].properties.name, features[0].geometry.coordinates.map(Math.round), features[0].layer.id]));
    await map.once("idle");
    click(270, 150);
    click(180, 150);
    click(270, 190);
    return heard;
  });
  assert.deepEqual(seen, [["dot", [10, 20], "names"]]);
});

test("a turn with the right button is no question for a menu", async () => {
  const seen = await browser.run(async ({ Map }) => {
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 400px; height: 300px";
    const map = new Map({ container });
    let told = 0;
    map.on("contextmenu", () => { told += 1; });
    const mouse = (type, clientX) => map.getCanvas().dispatchEvent(new MouseEvent(type, { clientX, clientY: 50, button: 2, bubbles: true, cancelable: true }));
    const ask = (to) => { mouse("mousedown", 50); return [mouse("contextmenu", to), told]; };
    const seen = [ask(50), ask(90)];
    // Then the menu of the browser may come again.
    map.dragRotate.disable();
    seen.push(ask(50));
    map.remove();
    return seen;
  });
  assert.deepEqual(seen, [[false, 1], [false, 1], [true, 2]]);
});
