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
    return (0, eval)(`(${act})`)({ ...rhumb, map, control, button, person, fail, look, dots, where, asked, heard, container });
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
