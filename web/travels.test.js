import assert from "node:assert/strict";
import { after, test } from "node:test";
import { openBrowser } from "../tests/browser/open_browser.js";
import { LngLatBounds } from "./lng_lat_bounds.js";

const browser = await openBrowser({});
after(() => browser.close());

/** Runs in the page: a map of 400 by 300 pixels, and `act` is the code of a test. It has a clock of its own, so it never has to wait. */
async function use(rhumb, { act, options, calm }) {
  const { requestAnimationFrame, cancelAnimationFrame, matchMedia } = window;
  // Some computers ask for less motion, also those of GitHub.
  window.matchMedia = () => ({ matches: calm });
  const frames = new Map();
  let count = 0;
  window.requestAnimationFrame = (frame) => { frames.set(++count, frame); return count; };
  window.cancelAnimationFrame = (number) => frames.delete(number);
  let clock = 1000;
  /** Lets so many milliseconds go by, with a drawing in every tenth. */
  const wait = (long) => {
    for (const end = clock + long; clock < end;) {
      clock += 10;
      const now = [...frames.values()];
      frames.clear();
      for (const frame of now) frame(clock);
    }
  };
  const container = document.body.appendChild(document.createElement("div"));
  container.style.cssText = "width: 400px; height: 300px";
  const map = new rhumb.Map({ container, center: [10, 20], zoom: 4, ...options });
  const heard = [];
  for (const type of ["movestart", "zoomstart", "move", "zoom", "zoomend", "moveend"]) map.on(type, () => { if (heard.at(-1) !== type) heard.push(type); });
  const where = () => [...map.getCenter().toArray(), map.getZoom()].map((n) => Math.round(n * 1e6) / 1e6);
  try {
    return await (0, eval)(`(${act})`)({ ...rhumb, map, heard, where, wait });
  } finally {
    map.remove();
    Object.assign(window, { requestAnimationFrame, cancelAnimationFrame, matchMedia });
  }
}
const run = (act, options, calm = false) => browser.run(use, { act: act.toString(), options, calm });

test("a map goes smoothly to a place, and says so", async () => {
  const seen = await run(({ map, heard, where, wait }) => {
    map.easeTo({ center: [12, 21], zoom: 5, duration: 100 });
    const soon = [map.isMoving(), map.isZooming(), ...where()];
    wait(50);
    const middle = map.getZoom();
    wait(100);
    const there = [...where(), map.isMoving(), map.isZooming()];
    const first = heard.splice(0);
    map.panTo([13, 21]);
    wait(480);
    const late = map.isMoving();
    wait(50);
    return { soon, middle, there, first, late, last: where(), second: heard, moving: map.isMoving() };
  });
  assert.deepEqual(seen.soon, [true, true, 10, 20, 4]);
  assert.ok(seen.middle > 4 && seen.middle < 5, `${seen.middle}`);
  assert.deepEqual(seen.there, [12, 21, 5, false, false]);
  assert.deepEqual([seen.first.slice(0, 2), seen.first.slice(-2)], [["movestart", "zoomstart"], ["zoomend", "moveend"]]);
  assert.deepEqual([seen.late, seen.last], [true, [13, 21, 5]]);
  assert.deepEqual(seen.second, ["movestart", "move", "moveend"]);
  assert.equal(seen.moving, false);
});

test("a flight zooms out on its way, and takes longer when it is slower", async () => {
  const seen = await run(({ map, where, wait }) => {
    let least = 99;
    map.on("zoom", () => { least = Math.min(least, map.getZoom()); });
    const time = (options) => { map.flyTo(options); let long = 0; for (; map.isMoving(); long += 10) wait(10); return long; };
    const fast = time({ center: [40, 30], zoom: 6 });
    const seen = { there: where(), low: least, fast, slow: time({ center: [10, 20], zoom: 4, speed: 0.6 }), screens: time({ center: [40, 30], zoom: 6, screenSpeed: 1.2 * 1.42 }) };
    // One that would take too long is there at once.
    map.flyTo({ center: [10, 20], zoom: 4, maxDuration: 100 });
    return { ...seen, last: where() };
  });
  assert.deepEqual([seen.there, seen.last], [[40, 30, 6], [10, 20, 4]]);
  assert.ok(seen.low < 4, `${seen.low}`);
  assert.ok(Math.abs(seen.slow / seen.fast - 2) < 0.05 && Math.abs(seen.screens - seen.fast) <= 10, JSON.stringify(seen));
});

test("for people who want less motion, only what is essential moves smoothly", async () => {
  const seen = await run(({ map, where }) => {
    map.flyTo({ center: [40, 30], zoom: 6 });
    const there = [...where(), map.isMoving()];
    map.easeTo({ zoom: 7, essential: true });
    return [...there, map.isMoving()];
  }, {}, true);
  assert.deepEqual(seen, [40, 30, 6, false, true]);
});

test("what stops a movement ends it before the next one starts", async () => {
  const seen = await run(({ map, heard, where, wait }) => {
    map.easeTo({ center: [40, 20] });
    wait(200);
    map.flyTo({ center: [10, 20], duration: 50 });
    const both = [...heard];
    wait(100);
    map.easeTo({ center: [40, 20] });
    wait(200);
    map.stop();
    const [at] = where();
    wait(100);
    const stays = at === where()[0] && !map.isMoving();
    map.easeTo({ zoom: 7 }).jumpTo({ zoom: 3 });
    wait(100);
    return { both, at, stays, zoom: map.getZoom(), moving: map.isMoving() };
  });
  assert.deepEqual(seen.both, ["movestart", "move", "moveend", "movestart", "zoomstart"]);
  assert.ok(seen.at > 10 && seen.at < 40, `${seen.at}`);
  assert.deepEqual([seen.stays, seen.zoom, seen.moving], [true, 3, false]);
});

test("the other ways to move, and their options", async () => {
  const seen = await run(({ map, where, wait }) => {
    const seen = [];
    const point = () => { const { x, y } = map.project([10, 20]); return [Math.round(x), Math.round(y)]; };
    for (const go of [() => map.panBy([50, 30]), () => map.easeTo({ center: [10, 20], offset: [-100, 20] }), () => map.easeTo({ zoom: 6, around: [10, 20] })]) {
      go();
      wait(600);
      seen.push(point());
    }
    map.zoomIn();
    wait(100);
    map.zoomIn();
    wait(600);
    seen.push(map.getZoom());
    map.zoomOut({ animate: false });
    seen.push(map.getZoom());
    // An own easing, that is there at once.
    map.jumpTo({ center: [0, 0], zoom: 4 }).panTo([10, 0], { easing: () => 1 });
    wait(20);
    seen.push(where()[0], map.isMoving());
    return seen;
  });
  assert.deepEqual(seen, [[150, 120], [100, 170], [100, 170], 8, 7, 10, true]);
});

test("a map shows all of an area", async () => {
  const area = [[5, 15], [20, 25]];
  const seen = await run(({ map, wait, LngLatBounds }) => {
    const area = [[5, 15], [20, 25]];
    const inside = () => { const b = map.getBounds(); return b.contains(area[0]) && b.contains(area[1]); };
    const start = map.getBounds().toArray().flat().map(Math.round);
    map.fitBounds(area, { padding: 20 });
    wait(5000);
    const seen = [inside(), Math.round(map.project([5, 25]).x)];
    map.fitBounds(new LngLatBounds([5, 15, 20, 25]), { linear: true, maxZoom: 2, padding: { left: 100 } });
    wait(600);
    return { start, seen: [...seen, inside(), Math.round(map.getZoom()), map.cameraForBounds(area, { padding: 500 }) === undefined] };
  });
  assert.deepEqual(seen.start, [1, 14, 19, 26]);
  assert.deepEqual(seen.seen, [true, 20, true, 2, true]);
  const first = await run(({ where }) => where(), { center: undefined, zoom: undefined, bounds: area, fitBoundsOptions: { maxZoom: 3 } });
  assert.deepEqual([first[0], first[2]], [12.5, 3]);
});

test("a tilted map fits all of an area inside its padding", async () => {
  const area = [[5, 15], [20, 25]];
  const corners = [[5, 15], [5, 25], [20, 15], [20, 25]];
  const seen = await run(({ map }) => {
    const area = [[5, 15], [20, 25]];
    const corners = [[5, 15], [5, 25], [20, 15], [20, 25]];
    const inside = () => corners.every(([lng, lat]) => { const p = map.project([lng, lat]); return p.x >= 20 - 0.01 && p.x <= 380 + 0.01 && p.y >= 20 - 0.01 && p.y <= 280 + 0.01; });
    map.fitBounds(area, { padding: 20, duration: 0 });
    const steep = [inside(), map.getPitch()];
    const withPitch = map.cameraForBounds(area, { padding: 20, pitch: 60 });
    const flat = map.cameraForBounds(area, { padding: 20 });
    map.jumpTo({ center: withPitch.center, zoom: withPitch.zoom, bearing: withPitch.bearing, pitch: withPitch.pitch });
    const applied = [inside(), map.getPitch()];
    map.fitBounds(area, { padding: 20, duration: 0, pitch: 0 });
    return { steep, applied, withPitch: [withPitch.pitch, "pitch" in withPitch], flat: [flat.pitch === undefined, "pitch" in flat], level: [inside(), map.getPitch()] };
  }, { pitch: 60 });
  assert.deepEqual(seen, { steep: [true, 60], applied: [true, 60], withPitch: [60, true], flat: [true, false], level: [true, 0] });
  const started = await run(({ map }) => {
    const corners = [[5, 15], [5, 25], [20, 15], [20, 25]];
    const inside = corners.every(([lng, lat]) => { const p = map.project([lng, lat]); return p.x >= -0.01 && p.x <= 400.01 && p.y >= -0.01 && p.y <= 300.01; });
    return [map.getPitch(), inside];
  }, { center: undefined, zoom: undefined, bounds: area, pitch: 60 });
  assert.deepEqual(started, [60, true]);
  const overridden = await run(({ map }) => map.getPitch(), { center: undefined, zoom: undefined, bounds: area, pitch: 60, fitBoundsOptions: { pitch: 0 } });
  assert.equal(overridden, 0);
});

test("an area grows, and knows its edges", () => {
  const area = new LngLatBounds();
  assert.ok(area.isEmpty());
  area.extend([3, 4]).extend({ lng: -1, lat: 9 }).extend([[0, 0], [1, 1]]).extend([-5, 2, 0, 3]);
  assert.deepEqual(area.toArray(), [[-5, 0], [3, 9]]);
  assert.deepEqual(area.getCenter().toArray(), [-1, 4.5]);
  assert.ok(area.contains([0, 5]) && !area.contains([4, 5]) && !area.isEmpty());
  assert.ok(new LngLatBounds([170, 0], [-170, 5]).contains([179, 1]));
});

test("a map turns, at once or smoothly, and says so", async () => {
  const seen = await run(({ map, wait }) => {
    const heard = [];
    for (const type of ["movestart", "rotatestart", "rotate", "zoom", "rotateend", "moveend"]) map.on(type, () => { if (heard.at(-1) !== type) heard.push(type); });
    const seen = { start: map.getBearing(), other: map.setBearing(270).getBearing(), jump: heard.splice(0) };
    map.setBearing(170).rotateTo(-170, { duration: 100 });
    wait(50);
    seen.middle = [map.isRotating(), Math.abs(map.getBearing()) > 170, map.isZooming()];
    wait(100);
    seen.end = [map.isRotating(), map.getBearing()];
    map.setBearing(5).snapToNorth({ duration: 100 });
    wait(200);
    seen.near = map.getBearing();
    map.setBearing(9).snapToNorth({ duration: 100 });
    wait(200);
    seen.far = Math.round(map.getBearing());
    map.resetNorth({ duration: 100 });
    wait(200);
    return { ...seen, north: map.getBearing() };
  }, { bearing: 30 });
  assert.deepEqual(seen, {
    start: 30, other: -90, jump: ["movestart", "rotatestart", "rotate", "rotateend", "moveend"],
    middle: [true, true, false], end: [false, -170], near: 0, far: 9, north: 0,
  });
});

test("a turned map knows its places", async () => {
  const seen = await run(({ map, wait }) => {
    const rounded = (point) => [point.x, point.y].map(Math.round);
    const seen = [rounded(map.project(map.unproject([320, 40])))];
    // North is on the left.
    const north = map.project([10, 25]);
    seen.push([north.x < 150, Math.round(north.y)]);
    const bounds = map.getBounds();
    seen.push([[0, 0], [400, 0], [0, 300], [400, 300]].every((corner) => bounds.contains(map.unproject([corner[0] * 0.999 + 0.2, corner[1] * 0.999 + 0.15]))));
    // It turns around a place.
    const place = map.unproject([320, 40]);
    map.easeTo({ bearing: 45, zoom: 5, around: place, duration: 100 });
    wait(50);
    seen.push(rounded(map.project(place)));
    wait(100);
    seen.push(rounded(map.project(place)));
    map.fitBounds([[5, 15], [20, 25]], { bearing: 90, animate: false });
    seen.push([map.getBearing(), Math.round(map.project([20, 20]).y)]);
    return seen;
  }, { bearing: 90 });
  assert.deepEqual(seen, [[320, 40], [true, 150], true, [320, 40], [320, 40], [90, 0]]);
});

test("a map tilts, at once or smoothly, and says so", async () => {
  const seen = await run(({ map, wait }) => {
    const heard = [];
    for (const type of ["movestart", "pitchstart", "pitch", "rotate", "pitchend", "moveend"]) map.on(type, () => { if (heard.at(-1) !== type) heard.push(type); });
    const seen = { start: map.getPitch(), jump: [map.setPitch(80).getPitch(), ...heard.splice(0)] };
    // The place under a point of the screen, and the point of that place again.
    const place = map.unproject([320, 40]);
    const point = map.project(place);
    seen.point = [point.x, point.y].map(Math.round);
    seen.far = map.unproject([200, 0]).lat - map.getCenter().lat > 2 * (map.getCenter().lat - map.unproject([200, 300]).lat);
    map.easeTo({ pitch: 20, duration: 100 });
    wait(50);
    seen.middle = map.getPitch() > 20 && map.getPitch() < 60;
    wait(100);
    seen.end = map.getPitch();
    map.setMaxPitch(10);
    seen.limits = [map.getPitch(), map.getMinPitch(), map.getMaxPitch()];
    map.setBearing(30).resetNorthPitch({ duration: 100 });
    wait(200);
    return { ...seen, flat: [map.getPitch(), map.getBearing()] };
  }, { pitch: 30 });
  assert.deepEqual(seen, {
    start: 30, jump: [60, "movestart", "pitchstart", "pitch", "pitchend", "moveend"],
    point: [320, 40], far: true, middle: true, end: 20, limits: [10, 0, 10], flat: [0, 0],
  });
});
