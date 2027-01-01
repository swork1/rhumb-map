import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { openBrowser } from "../tests/browser/open_browser.js";

const browser = await openBrowser();
after(() => browser.close());

const folder = join(process.cwd(), "web");
const text = readdirSync(folder).filter((name) => name.endsWith(".d.ts")).map((name) => readFileSync(join(folder, name), "utf8")).join("\n").replaceAll("\r", "");

/** The names in the body of a class or an interface, with what it gets from another. `own` are those of a class itself, and not of what it makes. */
function described(name, own = false) {
  const [, above, body] = text.match(new RegExp(`^export (?:class|interface) ${name}\\b(?:<\\w+>)?(?: extends (\\w+))?[^{\\n]*\\{([^]*?)\\}$`, "m")) ?? [];
  assert.ok(body, `${name} is described`);
  // Without comments, and without what a member takes and gives.
  let short = body.replace(/\/\*\*[^]*?\*\//g, "");
  for (let before; before !== short;) [before, short] = [short, short.replace(/\{[^{}]*\}/g, "").replace(/\([^()]+\)/g, "()")];
  const names = [...short.matchAll(/(?:^|;|\{) *(static )?(?:readonly )?(\w+)\??[(<:]/gm)].filter(([, isOwn]) => Boolean(isOwn) === own).map(([, , name]) => name);
  const base = above === "Error" ? (own ? [] : ["name", "message", "stack", "toString"]) : above ? described(above, own) : [];
  return new Set([...names, ...base].filter((name) => name !== "constructor"));
}

/** In the page: what there really is, without what is not promised. */
async function look(all) {
  const names = (thing) => {
    const found = [];
    for (let at = thing; at && at !== Object.prototype && at !== Function.prototype; at = Object.getPrototypeOf(at)) found.push(...Object.getOwnPropertyNames(at));
    return [...new Set(found)].filter((name) => !name.startsWith("_") && name !== "constructor");
  };
  const container = document.body.appendChild(document.createElement("div"));
  container.style.cssText = "width: 100px; height: 100px";
  const map = new all.Map({ container });
  const place = new all.LngLat(0, 0);
  const made = { Map: map, Marker: new all.Marker(), LngLat: place, Point: new all.Point(0, 0), AJAXError: new all.AJAXError(404, "Not Found", "/x", new Blob()), MercatorCoordinate: all.MercatorCoordinate.fromLngLat(place), FreeCameraOptions: map.getFreeCameraOptions() };
  // Only classes have members to compare; plain public functions are checked by name below.
  const classes = Object.keys(all).filter((name) => typeof all[name] === "function" && /^class\b/.test(String(all[name])));
  const seen = {
    exports: Object.keys(all),
    classes: Object.fromEntries(classes.map((name) => [name, { made: names(made[name] ?? all[name].prototype), own: Object.getOwnPropertyNames(all[name]).filter((one) => !["length", "name", "prototype"].includes(one)) }])),
    parts: Object.fromEntries(["dragPan", "scrollZoom", "dragRotate", "touchZoomRotate", "keyboard"].map((name) => [name, names(map[name])])),
  };
  map.remove();
  return seen;
}

test("the types name all that a page can use, and nothing else", async () => {
  const seen = await browser.run(look);
  for (const name of seen.exports.filter((name) => name !== "default")) assert.match(text, new RegExp(`^export (class|function|const) ${name}\\b`, "m"));
  for (const [name, { made, own }] of Object.entries(seen.classes)) {
    assert.deepEqual([...described(name)].sort(), made.sort(), name);
    assert.deepEqual([...described(name, true)].sort(), own.sort(), name);
  }
  const switches = { dragPan: "DragPanSwitch", scrollZoom: "ScrollZoomSwitch", dragRotate: "DragRotateSwitch", touchZoomRotate: "TouchZoomRotateSwitch", keyboard: "KeyboardSwitch" };
  for (const [name, kind] of Object.entries(switches)) {
    // These are for the map itself.
    const real = seen.parts[name].filter((one) => !["listen", "withParts", "rates", "isInMiddle"].includes(one));
    assert.deepEqual([...described(kind)].sort(), real.sort(), name);
  }
});

test("a page can write down only options that the map knows", () => {
  const options = JSON.parse(readFileSync(join(folder, "map.js"), "utf8").match(/^const OPTIONS = (\[[^\]]*\])/m)[1]);
  assert.deepEqual([...described("MapOptions")].sort(), options.sort());
});

test("the marker options are those of the marker", () => {
  const source = readFileSync(join(folder, "marker.js"), "utf8");
  const options = [...source.match(/^const OPTIONS = \{([^}]*)\};/m)[1].matchAll(/(\w+):/g)].map(([, name]) => name);
  assert.deepEqual([...described("MarkerOptions")].sort(), options.sort());
});

test("cameraForBounds takes a pitch and can give one", () => {
  assert.ok(described("CameraForBoundsOptions").has("pitch"));
  assert.match(text, /cameraForBounds\([^)]*\): \{[^}]*pitch\?: number/);
});
