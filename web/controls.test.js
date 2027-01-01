import assert from "node:assert/strict";
import { after, test } from "node:test";
import { openBrowser } from "../tests/browser/open_browser.js";

const browser = await openBrowser({});
after(() => browser.close());

const HEIGHTS = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const TERRAIN_STYLE = { version: 8, sources: { heights: { type: "raster-dem", tiles: [HEIGHTS], maxzoom: 0 } }, layers: [{ id: "b", type: "background" }] };

/** Runs in the page: a map of 400 by 300 pixels with the looks of the library, and `act` is the code of a test. */
async function use(rhumb, { act, options }) {
  if (!document.querySelector("link")) {
    const looks = document.createElement("link");
    Object.assign(looks, { rel: "stylesheet", href: "/web/rhumb-map.css" });
    const ready = new Promise((resolve) => looks.addEventListener("load", resolve));
    document.head.append(looks);
    await ready;
  }
  const container = document.body.appendChild(document.createElement("div"));
  container.style.cssText = "width: 400px; height: 300px";
  const map = new rhumb.Map({ container, center: [0, 0], zoom: 4, ...options });
  const still = async () => { do await new Promise(requestAnimationFrame); while (map.isMoving()); };
  const result = await (0, eval)(`(${act})`)({ ...rhumb, map, container, still });
  map.remove();
  return result;
}
const run = (act, options) => browser.run(use, { act: act.toString(), options });

test("controls come into their corners, and go", async () => {
  const seen = await run(({ map, container }) => {
    const heard = [];
    const control = (name, corner) => ({
      onAdd(given) { heard.push(`${name} ${given === map}`); this.box = document.createElement("i"); this.box.textContent = name; return this.box; },
      onRemove() { heard.push(`no ${name}`); this.box.remove(); },
      ...(corner && { getDefaultPosition: () => corner }),
    });
    const [a, b, c, d] = [control("a"), control("b", "top-left"), control("c"), control("d")];
    map.addControl(a).addControl(b).addControl(c, "bottom-right").addControl(d, "bottom-right").removeControl(b);
    const where = ["top-left", "top-right", "bottom-right"].map((corner) => container.querySelector(`.mapboxgl-ctrl-${corner}`).textContent);
    const has = [map.hasControl(a), map.hasControl(b)];
    const wrong = [];
    for (const given of [[{}], [control("e"), "middle"]]) try { map.addControl(...given); } catch (error) { wrong.push(error.message); }
    map.remove();
    return { heard, where, has, wrong, left: container.children.length };
  }, { attributionControl: false });
  assert.deepEqual(seen, {
    heard: ["a true", "b true", "c true", "d true", "no b", "no a", "no c", "no d"], where: ["", "a", "dc"], has: [true, false],
    wrong: ["a control must have onAdd and onRemove", 'a map has no corner "middle"'], left: 0,
  });
});

test("buttons zoom by one, and stop at the limits", async () => {
  const seen = await run(async ({ map, container, still, NavigationControl }) => {
    map.addControl(new NavigationControl());
    const [closer, wider] = container.querySelectorAll(".mapboxgl-ctrl-group button");
    const off = () => [closer.disabled, wider.disabled];
    const seen = [];
    for (const button of [closer, closer, wider, wider]) {
      button.click();
      await still();
      seen.push([Math.round(map.getZoom() * 100) / 100, ...off()]);
    }
    map.setMinZoom(4.5);
    seen.push([map.getZoom(), ...off()], [map.getMinZoom(), map.getMaxZoom()]);
    return seen;
  }, { maxZoom: 6 });
  assert.deepEqual(seen, [[5, false, false], [6, true, false], [5, false, false], [4, false, false], [4.5, false, true], [4.5, 6]]);
});

test("the compass can tilt with the map, and lay it flat", async () => {
  const seen = await run(({ map, container, NavigationControl }) => {
    map.addControl(new NavigationControl({ showZoom: false, visualizePitch: true }));
    map.jumpTo({ pitch: 40, bearing: 30 });
    const compass = container.querySelector(".mapboxgl-ctrl-group button");
    const tilted = compass.firstChild.style.transform;
    const { matchMedia } = window;
    window.matchMedia = () => ({ matches: true });
    compass.click();
    window.matchMedia = matchMedia;
    return [tilted, map.getPitch(), map.getBearing()];
  });
  assert.deepEqual(seen, ["rotateX(40deg) rotate(-30deg)", 0, 0]);
});

test("the compass shows where north is, and puts it on top", async () => {
  const seen = await run(async ({ map, container, still, NavigationControl }) => {
    const control = new NavigationControl({ showZoom: false });
    map.addControl(control);
    const [compass, ...others] = container.querySelectorAll(".mapboxgl-ctrl-group button");
    const seen = [others.length, compass.firstChild.style.transform];
    map.setBearing(0);
    map.setBearing(90);
    seen.push(compass.firstChild.style.transform);
    compass.click();
    await still();
    map.removeControl(control);
    map.addControl(new NavigationControl({ showCompass: false }));
    return [...seen, map.getBearing(), container.querySelectorAll(".mapboxgl-ctrl-compass").length];
  }, { bearing: 30 });
  assert.deepEqual(seen, [0, "rotate(-30deg)", "rotate(-90deg)", 0, 0]);
});

test("a terrain control turns 3D ground on and off and follows the map", async () => {
  const seen = await run(async ({ map, container, TerrainControl }) => {
    await map.once("load");
    const control = new TerrainControl({ source: "heights", exaggeration: 2 });
    map.addControl(control, "top-left");
    const button = container.querySelector(".mapboxgl-ctrl-top-left .mapboxgl-ctrl-terrain");
    const look = () => [map.getTerrain(), button.classList.contains("mapboxgl-ctrl-terrain-enabled"), button.title, button.ariaLabel];
    const before = look();
    const heard = [];
    map.on("terrain", ({ terrain }) => heard.push(terrain));
    button.click();
    const on = look();
    map.setTerrain(null);
    const off = look();
    map.setTerrain({ source: "heights", exaggeration: 3 });
    const changed = look();
    map.removeControl(control);
    return { before, on, off, changed, heard, left: container.querySelectorAll(".mapboxgl-ctrl-terrain").length,
      group: button.parentNode.className, names: button.className };
  }, { attributionControl: false, style: TERRAIN_STYLE });
  assert.deepEqual(seen.before, [null, false, "Turn on 3D ground", "Turn on 3D ground"]);
  assert.deepEqual(seen.on, [{ source: "heights", exaggeration: 2 }, true, "Turn off 3D ground", "Turn off 3D ground"]);
  assert.deepEqual(seen.off, [null, false, "Turn on 3D ground", "Turn on 3D ground"]);
  assert.deepEqual(seen.changed, [{ source: "heights", exaggeration: 3 }, true, "Turn off 3D ground", "Turn off 3D ground"]);
  assert.deepEqual(seen.heard, [{ source: "heights", exaggeration: 2 }, null, { source: "heights", exaggeration: 3 }]);
  assert.deepEqual([seen.left, seen.group, seen.names], [0, "mapboxgl-ctrl mapboxgl-ctrl-group", "mapboxgl-ctrl-terrain mapboxgl-ctrl-terrain-enabled"]);
});

test("the compass shows the map's roll, unless it is told not to", async () => {
  const seen = await run(({ map, container, NavigationControl }) => {
    const control = new NavigationControl({ showZoom: false });
    map.addControl(control);
    const compass = container.querySelector(".mapboxgl-ctrl-compass");
    map.jumpTo({ bearing: 30, roll: 20 });
    const rolled = compass.firstChild.style.transform;
    map.jumpTo({ roll: 0 });
    const flat = compass.firstChild.style.transform;
    map.removeControl(control);
    const tilted = new NavigationControl({ showZoom: false, visualizePitch: true });
    map.addControl(tilted);
    map.jumpTo({ bearing: 30, pitch: 40, roll: 20 });
    const both = container.querySelector(".mapboxgl-ctrl-compass").firstChild.style.transform;
    map.removeControl(tilted);
    map.addControl(new NavigationControl({ showZoom: false, visualizeRoll: false }));
    map.jumpTo({ bearing: 30, pitch: 0, roll: 20 });
    return { rolled, flat, both, still: container.querySelector(".mapboxgl-ctrl-compass").firstChild.style.transform };
  });
  assert.deepEqual(seen, { rolled: "rotate(-50deg)", flat: "rotate(-30deg)", both: "rotate(-20deg) rotateX(40deg) rotate(-30deg)", still: "rotate(-30deg)" });
});

test("the scale tells a round length, and is that long", async () => {
  const seen = await run(({ map, container, ScaleControl }) => {
    const scale = new ScaleControl();
    map.addControl(scale);
    const bar = container.querySelector(".mapboxgl-ctrl-scale");
    const seen = [];
    const look = () => seen.push([bar.textContent, bar.offsetWidth]);
    look();
    for (const zoom of [0, 10, 22]) { map.setZoom(zoom); look(); }
    for (const unit of ["imperial", "nautical"]) { scale.setUnit(unit); look(); }
    return seen;
  });
  // On the equator at zoom 4, a pixel is 4,888 meters with a radius of 6,371 km.
  assert.deepEqual(seen[0], ["300 km", 61]);
  assert.match(seen[1][0], /^5000 km$/);
  assert.match(seen[2][0], /^5 km$/);
  assert.match(seen[3][0], /^1 m$/);
  assert.match(seen[4][0], /^5 ft$/);
  assert.match(seen[5][0], /^0\.001 nm$/);
  for (const [, width] of seen) assert.ok(width >= 30 && width <= 100, `${width}`);
});

test("credits are shown, without anything else that is in them", async () => {
  const attribution = '© <a href="https://example.com/a" onclick="window.bad = 1">Some <b>one</b></a> <a href="javascript:window.bad=1">x</a><img src="/no" onerror="window.bad = 1"><script>window.bad = 1</script>';
  const seen = await run(async ({ map, container }) => {
    await map.once("idle");
    const box = container.querySelector(".mapboxgl-ctrl-attrib");
    const button = box.querySelector("button");
    const inner = box.querySelector(".mapboxgl-ctrl-attrib-inner");
    const seen = { html: inner.innerHTML, shown: [inner.offsetWidth > 0] };
    const look = () => seen.shown.push(inner.offsetWidth > 0);
    map.fire("dragstart");
    look();
    button.click();
    look();
    container.style.width = "800px";
    map.resize();
    map.fire("dragstart");
    look();
    map.removeLayer("a");
    await map.once("idle");
    seen.later = inner.textContent;
    return { ...seen, bad: window.bad };
  }, { customAttribution: "<i>Mine</i>", style: { version: 8, sources: { s: { type: "geojson", data: { type: "Point", coordinates: [0, 0] }, attribution } },
    layers: [{ id: "a", type: "circle", source: "s" }] } });
  assert.deepEqual(seen, {
    html: '<i>Mine</i> | © <a href="https://example.com/a" target="_blank" rel="noopener nofollow">Some one</a> x', shown: [true, false, true, true],
    later: "Mine",
  });
});

test("a map without credits shows no box for them", async () => {
  const seen = await run(({ container }) => container.querySelector(".mapboxgl-ctrl-attrib").offsetWidth);
  assert.equal(seen, 0);
});

test("fullscreen uses a class without the API or with pseudo, and fires its events", async () => {
  const seen = await run(({ map, container, FullscreenControl }) => {
    const real = Object.getOwnPropertyDescriptor(Document.prototype, "fullscreenEnabled");
    const setEnabled = (on) => Object.defineProperty(document, "fullscreenEnabled", { configurable: true, get: () => on });
    setEnabled(false);
    const control = new FullscreenControl();
    const heard = [];
    for (const type of ["fullscreenstart", "fullscreenend"]) control.on(type, ({ target }) => heard.push([type, target === control]));
    map.addControl(control, "top-left");
    const button = container.querySelector(".mapboxgl-ctrl-top-left button");
    const before = [button.className, container.classList.contains("mapboxgl-pseudo-fullscreen"), button.hidden];
    button.click();
    const on = [button.className, container.classList.contains("mapboxgl-pseudo-fullscreen"), getComputedStyle(container).position];
    button.click();
    const off = [button.className, container.classList.contains("mapboxgl-pseudo-fullscreen")];
    map.removeControl(control);
    setEnabled(true);
    const other = new FullscreenControl({ pseudo: true });
    const heard2 = [];
    other.on("fullscreenstart", () => heard2.push("start")).on("fullscreenend", () => heard2.push("end"));
    map.addControl(other, "top-left");
    const button2 = container.querySelector(".mapboxgl-ctrl-top-left button");
    button2.click();
    const pseudoOn = container.classList.contains("mapboxgl-pseudo-fullscreen");
    button2.click();
    const pseudoOff = container.classList.contains("mapboxgl-pseudo-fullscreen");
    map.removeControl(other);
    if (real) Object.defineProperty(document, "fullscreenEnabled", real); else delete document.fullscreenEnabled;
    return { before, on, off, heard, pseudoOn, pseudoOff, heard2 };
  });
  assert.deepEqual(seen.before, ["mapboxgl-ctrl-fullscreen", false, false]);
  assert.deepEqual(seen.on, ["mapboxgl-ctrl-shrink", true, "fixed"]);
  assert.deepEqual(seen.off, ["mapboxgl-ctrl-fullscreen", false]);
  assert.deepEqual(seen.heard, [["fullscreenstart", true], ["fullscreenend", true]]);
  assert.deepEqual([seen.pseudoOn, seen.pseudoOff, seen.heard2], [true, false, ["start", "end"]]);
});

test("the logo control is empty and hidden, and the logo option is quiet", async () => {
  const seen = await run(({ map, container, LogoControl, Map }) => {
    const warnings = [];
    const before = console.warn;
    console.warn = (...args) => warnings.push(args.join(" "));
    let logo;
    try {
      const other = document.body.appendChild(document.createElement("div"));
      const quiet = new Map({ container: other, maplibreLogo: true, logoPosition: "top-left" });
      quiet.remove();
      other.remove();
    } catch (error) {
      warnings.push(error.message);
    } finally {
      console.warn = before;
    }
    map.addControl(logo = new LogoControl(), "bottom-left");
    const box = container.querySelector(".mapboxgl-ctrl-bottom-left .mapboxgl-ctrl");
    return { warnings, hidden: box.hidden, children: box.children.length, className: box.className,
      corner: logo.getDefaultPosition(), shown: box.offsetWidth };
  });
  assert.deepEqual(seen, { warnings: [], hidden: true, children: 0, className: "mapboxgl-ctrl", corner: "bottom-left", shown: 0 });
});

test("a map can fill the screen", async () => {
  const seen = await run(({ map, FullscreenControl, container }) => {
    let large = null;
    const [real, enabled] = ["fullscreenElement", "fullscreenEnabled"].map((name) => Object.getOwnPropertyDescriptor(Document.prototype, name));
    Object.defineProperty(document, "fullscreenElement", { configurable: true, get: () => large });
    Object.defineProperty(document, "fullscreenEnabled", { configurable: true, get: () => true });
    const change = (to) => async () => { large = to; document.dispatchEvent(new Event("fullscreenchange")); };
    container.requestFullscreen = change(container);
    document.exitFullscreen = change(null);
    const control = new FullscreenControl();
    map.addControl(control, "top-left");
    const button = container.querySelector(".mapboxgl-ctrl-top-left button");
    const seen = [button.className];
    for (let i = 0; i < 2; i++) { button.click(); seen.push(button.className); }
    map.removeControl(control);
    for (const name of ["fullscreenElement", "fullscreenEnabled", "exitFullscreen"]) delete document[name];
    return [...seen, Boolean(real && enabled)];
  });
  assert.deepEqual(seen, ["mapboxgl-ctrl-fullscreen", "mapboxgl-ctrl-shrink", "mapboxgl-ctrl-fullscreen", true]);
});
