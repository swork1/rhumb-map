import assert from "node:assert/strict";
import { after, test } from "node:test";
import { openBrowser } from "../tests/browser/open_browser.js";

const browser = await openBrowser({});
after(() => browser.close());

/** Runs in the page: a map of 400 by 300 pixels, a person who is where the test says, and `act` is the code of the test. */
async function use(rhumb, { act, options }) {
  // Then all movements are there at once, on every computer.
  const { matchMedia } = window;
  window.matchMedia = () => ({ matches: true });
  const container = document.body.appendChild(document.createElement("div"));
  container.style.cssText = "width: 400px; height: 300px";
  const map = new rhumb.Map({ container, center: [0, 0], zoom: 3 });
  const asked = [];
  let answer;
  const ask = (name) => (found, failed, options) => { asked.push([name, options.timeout]); answer = { found, failed }; return 7; };
  const geolocation = { getCurrentPosition: ask("once"), watchPosition: ask("watch"), clearWatch: (number) => asked.push(["clear", number]) };
  const control = new rhumb.GeolocateControl({ ...options, geolocation });
  const heard = [];
  for (const type of ["geolocate", "error", "trackuserlocationstart", "trackuserlocationend"]) control.on(type, (event) => heard.push(event.code ? `${type} ${event.code}` : type));
  map.addControl(control);
  const button = container.querySelector(".mapboxgl-ctrl-geolocate");
  const person = (longitude, latitude, accuracy = 1000) => answer.found({ coords: { longitude, latitude, accuracy }, timestamp: 1 });
  const fail = (code) => answer.failed({ code, message: "no" });
  const look = () => /geolocate-([\w-]+)/.exec(button.className)?.[1] ?? "";
  const dots = () => container.querySelectorAll(".mapboxgl-user-location-dot").length;
  const where = () => map.getCenter().toArray().map((n) => Math.round(n * 1000) / 1000);
  try {
    return await (0, eval)(`(${act})`)({ ...rhumb, map, control, button, person, fail, look, dots, where, asked, heard, container });
  } finally {
    map.remove();
    window.matchMedia = matchMedia;
  }
}
const run = (act, options) => browser.run(use, { act: act.toString(), options });

test("a press shows where the person is", async () => {
  const seen = await run(({ map, button, person, look, dots, where, asked, heard, container }) => {
    button.click();
    const waiting = look();
    person(10, 20);
    const circle = container.querySelector(".mapboxgl-user-location-accuracy-circle");
    const size = parseFloat(circle.style.width);
    const seen = { waiting, after: look(), dots: dots(), where: where(), zoom: map.getZoom() };
    map.setZoom(map.getZoom() - 1);
    return { ...seen, size, half: parseFloat(circle.style.width), asked, heard };
  });
  assert.deepEqual([seen.waiting, seen.after, seen.dots, seen.where], ["waiting", "", 1, [10, 20]]);
  assert.ok(seen.zoom > 12 && seen.zoom < 15, `${seen.zoom}`);
  // All of the circle can be seen, and nothing more.
  assert.ok(Math.abs(seen.size - 300) < 3, `${seen.size}`);
  assert.ok(Math.abs(seen.half - seen.size / 2) <= 1);
  assert.deepEqual([seen.asked, seen.heard], [[["once", 6000]], ["geolocate"]]);
});

test("the map follows the person, until it goes somewhere else", async () => {
  const seen = await run(({ map, button, person, fail, look, dots, where, asked, heard }) => {
    const seen = [];
    const see = () => seen.push([look(), ...where()]);
    button.click();
    person(10, 20);
    see();
    person(11, 20);
    see();
    map.jumpTo({ center: [50, 0] });
    person(12, 20);
    see();
    fail(2);
    see();
    person(13, 20);
    button.click();
    see();
    fail(3);
    see();
    button.click();
    see();
    // A late answer does nothing.
    person(14, 20);
    see();
    return { seen, dots: dots(), asked, heard };
  }, { trackUserLocation: true, positionOptions: { timeout: 5 } });
  assert.deepEqual(seen.seen, [["active", 10, 20], ["active", 11, 20], ["background", 50, 0], ["background-error", 50, 0], ["active", 13, 20],
    ["active-error", 13, 20], ["", 13, 20], ["", 13, 20]]);
  assert.deepEqual([seen.dots, seen.asked], [0, [["watch", 5], ["clear", 7]]]);
  assert.deepEqual(seen.heard, ["trackuserlocationstart", "geolocate", "geolocate", "trackuserlocationend", "geolocate", "error 2", "geolocate",
    "trackuserlocationstart", "error 3", "trackuserlocationend"]);
});

test("a person can say no, and a control that is gone hears nothing", async () => {
  const seen = await run(({ map, control, button, person, fail, dots, asked, heard }) => {
    button.click();
    fail(1);
    const seen = [button.disabled, control.trigger(), dots()];
    map.removeControl(control).addControl(control);
    control.trigger();
    map.removeControl(control);
    person(1, 1);
    return [...seen, control.trigger(), dots(), asked.length, heard];
  });
  assert.deepEqual(seen, [true, false, 0, false, 0, 2, ["error 1"]]);
});

test("a page can put its own functions in place of some, and set the state", async () => {
  const seen = await run(({ map, control, button, person, look, where, heard }) => {
    const seen = [];
    const see = () => seen.push([control._watchState, look(), ...where()]);
    const [success, marker] = [control._onSuccess.bind(control), control._updateMarker.bind(control)];
    const drawn = [];
    control._onSuccess = (position) => { drawn.push(control._lastKnownPosition?.coords.longitude); success(position); };
    control._updateMarker = (position) => { drawn.push("dot"); marker(position); };
    control._updateCamera = () => drawn.push("camera");
    control.once("geolocate", () => { control._watchState = "BACKGROUND"; });
    control.trigger();
    person(10, 20);
    see();
    person(11, 20);
    // The page moves the map itself, and the person did not leave.
    control._setWatchState("BACKGROUND");
    control.trigger();
    map.jumpTo({ center: [11, 20] }, { geolocateSource: true });
    see();
    map.jumpTo({ center: [30, 20] });
    see();
    return { seen, drawn, heard, pressed: button.ariaPressed };
  }, { trackUserLocation: true });
  assert.deepEqual(seen.seen, [["BACKGROUND", "background", 0, 0], ["ACTIVE_LOCK", "active", 11, 20], ["BACKGROUND", "background", 30, 20]]);
  assert.deepEqual(seen.drawn, [null, "dot", "camera", 10, "dot", "camera"]);
  assert.deepEqual(seen.heard, ["trackuserlocationstart", "geolocate", "geolocate", "trackuserlocationstart", "trackuserlocationend"]);
  assert.equal(seen.pressed, "true");
});

test("the map can stay while the dot follows, and parts can be hidden", async () => {
  const seen = await run(({ control, button, person, look, dots, where, container }) => {
    const seen = [];
    const see = () => seen.push([look(), ...where(), dots(), container.querySelectorAll(".mapboxgl-user-location-accuracy-circle").length]);
    button.click();
    person(10, 20);
    see();
    seen.push(control.setFollowUserLocation(true) === control);
    see();
    control.setFollowUserLocation(false).setShowAccuracyCircle(false);
    person(11, 20);
    see();
    control.setShowUserLocation(false);
    see();
    control.setShowUserLocation().setShowAccuracyCircle();
    see();
    return seen;
  }, { trackUserLocation: true, followUserLocation: false });
  assert.deepEqual(seen, [["background", 0, 0, 1, 1], true, ["active", 10, 20, 1, 1], ["background", 10, 20, 1, 0], ["background", 10, 20, 0, 0], ["background", 10, 20, 1, 1]]);
});

test("an arrow shows where the device points", async () => {
  const seen = await run(async ({ map, control, button, person, container }) => {
    const dot = () => container.querySelector(".mapboxgl-user-location-dot");
    const see = () => [dot().classList.contains("mapboxgl-user-location-show-heading"), /rotate\((.+?)deg/.exec(dot().style.transform)?.[1]];
    const turn = (alpha, absolute) => window.dispatchEvent(new DeviceOrientationEvent("deviceorientationabsolute", { alpha, absolute }));
    button.click();
    person(10, 20);
    // The browser may take a moment to allow it.
    await DeviceOrientationEvent.requestPermission?.();
    await new Promise((done) => setTimeout(done, 50));
    const seen = [see()];
    turn(90, false);
    seen.push(see());
    turn(270, true);
    seen.push(see());
    map.setBearing(30);
    seen.push(see());
    control._onDeviceOrientation({ webkitCompassHeading: 200 });
    seen.push(see());
    // The first press goes back to the person, as the map was turned. The second one ends it.
    button.click();
    button.click();
    turn(270, true);
    button.click();
    person(10, 20);
    seen.push(see()[0]);
    return seen;
  }, { trackUserLocation: true, showUserHeading: true });
  assert.deepEqual(seen, [[false, null], [false, null], [true, "90"], [true, "60"], [true, "170"], false]);
});
