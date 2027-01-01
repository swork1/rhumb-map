import assert from "node:assert/strict";
import { after, test } from "node:test";
import { openBrowser } from "../tests/browser/open_browser.js";

const browser = await openBrowser({});
after(() => browser.close());

/** A map of 64 by 64 pixels, with a wall of 3107 meters from west to east, and `act` is the code of a test. */
async function use(rhumb, act) {
  const container = document.body.appendChild(document.createElement("div"));
  container.style.cssText = "width: 64px; height: 64px";
  const picture = document.createElement("canvas");
  picture.width = picture.height = 64;
  const drawing = picture.getContext("2d");
  drawing.fillStyle = "rgb(1, 134, 160)"; // 0 meters in the encoding of Mapbox.
  drawing.fillRect(0, 0, 64, 64);
  drawing.fillStyle = "rgb(2, 0, 0)"; // About 3107 meters.
  drawing.fillRect(0, 30, 64, 2);
  const map = new rhumb.Map({ container, attributionControl: false, interactive: false, zoom: 2, center: [0, 17], pitch: 60,
    style: { version: 8, layers: [{ id: "b", type: "background", paint: { "background-color": "#00f" } }],
      sources: { heights: { type: "raster-dem", tiles: [picture.toDataURL()], maxzoom: 0 } } } });
  await map.once("load");
  const idle = () => new Promise((done) => map.once("idle", done));
  const look = (marker) => [marker.getElement().style.opacity, marker.getElement().classList.contains("mapboxgl-marker-covered")];
  const box = (opacity) => { const one = document.createElement("div"); one.style.cssText = `width: 8px; height: 8px; opacity: ${opacity}`; return one; };
  const result = await (0, eval)(`(${act})`)({ ...rhumb, map, idle, look, box });
  map.remove();
  return result;
}
const run = (act) => browser.run(use, act.toString());

test("a marker behind a ridge is faint, and normal again turned around or without terrain", async () => {
  const seen = await run(async ({ map, idle, look, box, Marker, Popup }) => {
    const marker = new Marker(box("0.4")).setLngLat([0, 20]).addTo(map);
    const popup = new Popup().setText("hi");
    marker.setPopup(popup);
    marker.togglePopup();
    const before = [popup.isOpen(), ...look(marker)];
    map.setTerrain({ source: "heights", exaggeration: 300 });
    await idle();
    const covered = [popup.isOpen(), ...look(marker)];
    marker.togglePopup();
    const staysShut = popup.isOpen();
    map.setBearing(180);
    await idle();
    const turned = [popup.isOpen(), ...look(marker)];
    map.setBearing(0);
    await idle();
    const again = look(marker);
    map.setTerrain();
    await idle();
    const flat = look(marker);
    return { before, covered, staysShut, turned, again, flat };
  });
  assert.deepEqual(seen.before, [true, "0.4", false]);
  assert.deepEqual(seen.covered, [false, "0.2", true]);
  assert.equal(seen.staysShut, false);
  assert.deepEqual(seen.turned, [false, "0.4", false]);
  assert.deepEqual(seen.again, ["0.2", true]);
  assert.deepEqual(seen.flat, ["0.4", false]);
});

test("marker opacity options and setOpacity work while covered and uncovered", async () => {
  const seen = await run(async ({ map, idle, look, box, Marker }) => {
    map.setTerrain({ source: "heights", exaggeration: 300 });
    await idle();
    const plain = new Marker().setLngLat([0, 20]).addTo(map);
    const own = new Marker(box("0.55")).setLngLat([0, 20]).addTo(map);
    const both = new Marker(box("0.1"), { opacity: 0.8, opacityWhenCovered: 0.3, occludedOpacity: 0.9 }).setLngLat([0, 20]).addTo(map);
    const named = new Marker({ element: box("0.33"), occludedOpacity: "0.6" }).setLngLat([0, 20]).addTo(map);
    const changing = new Marker(box("0.44")).setLngLat([0, 20]).addTo(map);
    const first = [look(plain), look(own), look(both), look(named), look(changing)];
    changing.setOpacity("0.5", "0.7");
    const changed = look(changing);
    named.setOpacity(0.9);
    const kept = look(named);
    named.setOpacity();
    const reset = look(named);
    named.setOpacity(undefined, "0.6");
    map.setBearing(180);
    await idle();
    const uncovered = [look(plain), look(own), look(both), look(named), look(changing)];
    map.setBearing(0);
    await idle();
    changing.setOpacity();
    const resetCovered = look(changing);
    map.setBearing(180);
    await idle();
    const resetUncovered = [look(plain), look(changing)];
    map.setBearing(0);
    await idle();
    map.setTerrain();
    await idle();
    const flat = [look(plain), look(own), look(both), look(named), look(changing)];
    own.getElement().style.opacity = "0.7";
    map.setTerrain({ source: "heights", exaggeration: 300 });
    await idle();
    const late = [look(own)];
    map.setTerrain();
    await idle();
    late.push(look(own));
    return { kept, reset, late, first, changed, uncovered, resetCovered, resetUncovered, flat };
  });
  assert.deepEqual(seen.first, [["0.2", true], ["0.2", true], ["0.3", true], ["0.6", true], ["0.2", true]]);
  assert.deepEqual(seen.changed, ["0.7", true]);
  assert.deepEqual([seen.kept, seen.reset], [["0.6", true], ["0.2", true]]);
  assert.deepEqual(seen.late, [["0.2", true], ["0.7", false]]);
  assert.deepEqual(seen.uncovered, [["", false], ["0.55", false], ["0.8", false], ["0.33", false], ["0.5", false]]);
  assert.deepEqual(seen.resetCovered, ["0.2", true]);
  assert.deepEqual(seen.resetUncovered, [["", false], ["0.44", false]]);
  assert.deepEqual(seen.flat, [["", false], ["0.55", false], ["0.8", false], ["0.33", false], ["0.44", false]]);
});

test("a popup behind a ridge is faint only when locationOccludedOpacity is given", async () => {
  const seen = await run(async ({ map, idle, Popup }) => {
    const plain = new Popup().setLngLat([0, 20]).setText("plain").addTo(map);
    const text = new Popup({ locationOccludedOpacity: "0.35" }).setLngLat([0, 20]).setText("faint").addTo(map);
    const number = new Popup({ locationOccludedOpacity: 0.5 }).setLngLat([0, 20]).setText("num").addTo(map);
    const opacities = () => [plain, text, number].map((one) => one.getElement().style.opacity);
    const before = opacities();
    map.setTerrain({ source: "heights", exaggeration: 300 });
    await idle();
    const covered = [...opacities(), text.isOpen()];
    map.setBearing(180);
    await idle();
    const turned = opacities().slice(1);
    map.setBearing(0);
    await idle();
    const again = opacities().slice(1);
    map.setTerrain();
    await idle();
    return { before, covered, turned, again, flat: opacities().slice(1) };
  });
  assert.deepEqual(seen.before, ["", "", ""]);
  assert.deepEqual(seen.covered, ["", "0.35", "0.5", true]);
  assert.deepEqual(seen.turned, ["", ""]);
  assert.deepEqual(seen.again, ["0.35", "0.5"]);
  assert.deepEqual(seen.flat, ["", ""]);
});

test("a map without terrain never touches opacity", async () => {
  const seen = await run(async ({ map, idle, look, box, Marker }) => {
    const pin = new Marker().setLngLat([0, 20]).addTo(map);
    const own = new Marker(box("0.5")).setLngLat([0, 20]).addTo(map);
    const given = new Marker({ element: box("0.5"), opacity: 0.8 }).setLngLat([0, 20]).addTo(map);
    const before = [pin.getElement().style.opacity, look(own), look(given)];
    map.jumpTo({ center: [0.1, 17] });
    await idle();
    pin.setLngLat([0, 19]);
    map.triggerRepaint();
    await idle();
    return { before, after: [pin.getElement().style.opacity, look(own), look(given)] };
  });
  assert.deepEqual(seen.before, ["", ["0.5", false], ["0.8", false]]);
  assert.deepEqual(seen.after, ["", ["0.5", false], ["0.8", false]]);
});
