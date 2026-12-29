// Draws one test in the page, and compares it with the expected pictures, or what is in a place of it with the expected answer.
// The settings are in `metadata.test` of its style.

import pixelmatch from "/pixelmatch/index.js";
import { compareAnswer } from "./answer.js";
import { readMap, readPicture, showPixels } from "./picture.js";

const LIMIT = 15_000; // milliseconds for one test
// Settings of a test that go to the map as they are.
const OPTIONS = ["maxPitch", "maxZoom", "fadeDuration", "localIdeographFontFamily", "crossSourceCollisions", "terrainSkirtLength"];
// Settings that switch on something of the map after it is made.
const SWITCHES = { debug: "showTileBoundaries", showOverdrawInspector: "showOverdrawInspector", showPadding: "showPadding",
  collisionDebug: "showCollisionBoxes" };

/** Something that our library does not have yet. */
class Missing extends Error {}

export async function draw({ name, style: text, expected, answer, ours, entry }) {
  const style = JSON.parse(text.replaceAll("local://", `${location.origin}/assets/`));
  const library = await import(entry);
  const test = { width: 512, height: 512, pixelRatio: 1, allowed: 0.00025, threshold: 0.1285, ...style.metadata?.test };
  const missing = [];
  const { warn } = console;
  console.warn = (text, ...rest) => {
    const found = /^Rhumb Map: not supported yet: (.*)/.exec(text);
    if (found) missing.push(found[1]); else warn(text, ...rest);
  };
  let map;
  let trouble = "";
  try {
    const drawing = (async () => {
      if (test.addFakeCanvas) await paint(document.body.appendChild(Object.assign(document.createElement("canvas"), { id: test.addFakeCanvas.id })), test.addFakeCanvas.image);
      map = start(library, style, test, ours);
      const expectedError = /^geojson\/(external|inline)-(invalid|malformed)$/.test(name);
      const errors = [];
      const failure = new Promise((_, reject) => map.on("error", (event) => expectedError ? errors.push(event) : reject(event.error)));
      failure.catch((error) => { trouble = error?.message ?? String(error); });
      // Some tests are about errors that MapLibre carries on after. Our map does not get that far yet.
      const steps = finish(map, test, ours, answer);
      await (ours ? Promise.race([steps, failure]) : steps);
      if (ours && expectedError && (errors.length !== 1 || !errors[0].sourceId)) throw new Error(`expected one error with a sourceId, got ${errors.length}`);
      return answer ? ask(map, style, test) : readMap(map, test);
    })();
    const late = new Promise((_, reject) => setTimeout(() => reject(new Error("took too long")), LIMIT));
    const got = await Promise.race([drawing, late]);
    if (missing.length > 0) throw new Missing(missing[0]);
    const compared = answer ? compareAnswer(got, answer) : await compare(got, expected, test);
    if (compared.why && trouble) compared.why += `, after: ${trouble}`;
    return compared;
  } catch (error) {
    if (missing.length > 0) return { result: "missing", why: missing[0] };
    if (error instanceof Missing) return { result: "missing", why: error.message };
    return { result: "error", why: String(error?.message ?? error) };
  } finally {
    console.warn = warn;
    map?.remove();
    document.getElementById(test.addFakeCanvas?.id)?.remove();
  }
}

function start(library, style, test, ours) {
  const container = document.body.appendChild(document.createElement("div"));
  container.style.cssText = `width: ${test.width}px; height: ${test.height}px`;
  const options = { container, style, interactive: false, attributionControl: false, pixelRatio: test.pixelRatio };
  for (const name of OPTIONS) if (name in test) options[name] = test[name];
  const drawing = { antialias: test.antialias ?? false, preserveDrawingBuffer: true };
  if (ours) return new library.Map({ fadeDuration: 0, localIdeographFontFamily: false, ...options, ...drawing });
  library.setWorkerUrl?.("/library/dist/maplibre-gl-worker.mjs");
  return new library.Map({ fadeDuration: 0, localIdeographFontFamily: false, maxCanvasSize: [8192, 8192], ...options,
    canvasContextAttributes: drawing });
}

async function finish(map, test, ours, answer) {
  let idle = false;
  map.on("idle", () => { idle = true; });
  if (!ours) map.repaint = test.continuesRepaint ?? true;
  for (const [setting, name] of Object.entries(SWITCHES)) {
    if (!test[setting] || answer) continue; // They do not change what is in a place.
    if (!(name in map)) throw new Missing(`map.${name}`);
    if (setting !== "collisionDebug") map[name] = true;
  }
  await map.once("load");
  const operations = [...(test.operations ?? [])];
  // The others wait until nothing fades any more.
  const clock = operations.every(([name, time]) => name !== "idle" && (name !== "wait" || typeof time === "number")) && new Clock();
  try { await follow(map, test, ours, answer, operations, clock, () => idle); } finally { if (clock) clock.stop(); }
}

/** Time for the pictures of a map, which only goes on when a test says so. So a slow computer draws the same. What the map asked for comes meanwhile. */
class Clock {
  #real = window.requestAnimationFrame;
  #now = performance.now();
  constructor() { window.requestAnimationFrame = (run) => this.#real.call(window, () => run(this.#now)); }
  add(time) { this.#now += time; }
  stop() { window.requestAnimationFrame = this.#real; }
}

async function follow(map, test, ours, answer, operations, clock, isIdle) {
  if (test.collisionDebug) {
    map.showCollisionBoxes = true;
    operations.push(["wait"]);
  }
  for (const [name, ...given] of operations) {
    if (name === "wait" && given.length === 0) while (!map.loaded()) await map.once("render");
    else if (name === "wait" && typeof given[0] === "string") await map.once(given[0]);
    else if (name === "wait") { await sleep(given[0]); if (clock) clock.add(given[0]); await render(map); }
    else if (name === "sleep") await sleep(given[0]);
    else if (name === "idle") { map.repaint = false; if (!isIdle()) await map.once("idle"); }
    else if (name === "setStyle") map.setStyle(await styleAt(given[0]), ours ? undefined : { localIdeographFontFamily: false });
    else if (name === "updateFakeCanvas") {
      // What the canvas has when it pauses is drawn, and what comes later is not.
      const [canvas, source] = [document.getElementById(test.addFakeCanvas.id), map.getSource(given[0])];
      source.play();
      await paint(canvas, given[1]);
      source.pause();
      await paint(canvas, given[2]);
      await render(map);
    } else if (name === "addImage") await addImage(map, ...given);
    else if (typeof map[name] === "function") map[name](...given);
    else throw new Missing(`${name}()`);
  }
}

function ask(map, { metadata }, test) {
  if (!test.queryGeometry) return [];
  return map.queryRenderedFeatures(test.queryGeometry, test.queryOptions ?? {}).map((feature) => {
    const { layer, ...rest } = JSON.parse(JSON.stringify(feature.toJSON?.() ?? feature));
    return metadata.skipLayerDelete ? { layer, ...rest } : rest;
  });
}

/** The tests go on as if the style is there at once, so download it first. */
const styleAt = async (style) => typeof style === "string" ? (await fetch(style)).json() : style;

const sleep = (time) => new Promise((resolve) => setTimeout(resolve, time));

async function render(map) {
  const done = map.once("render");
  map.triggerRepaint();
  await done;
}

async function addImage(map, name, address, options = {}) {
  if (!map.addImage) throw new Missing("addImage()");
  map.addImage(name, await loadImage(address), options);
}

async function loadImage(address) {
  const image = new Image();
  image.src = `/assets/${address.replace(/^\.?\//, "")}`;
  await image.decode();
  return image;
}

async function paint(canvas, address) {
  const image = await loadImage(address);
  Object.assign(canvas, { width: image.width, height: image.height });
  canvas.getContext("2d").drawImage(image, 0, 0);
}

/** Close enough to one of the pictures is enough: some have several, for different computers. */
async function compare(got, expected, test) {
  const width = Math.floor(test.reportWidth ?? test.width * test.pixelRatio);
  const height = Math.floor(test.reportHeight ?? test.height * test.pixelRatio);
  if (got.width !== width || got.height !== height) {
    return { result: "error", why: `the picture is ${got.width} by ${got.height}, not ${width} by ${height}` };
  }
  let best;
  for (const address of expected) {
    const wanted = await readPicture(address);
    if (wanted.width !== width || wanted.height !== height) continue;
    const differs = new Uint8Array(got.data.length);
    const part = pixelmatch(got.data, wanted.data, differs, width, height, { threshold: test.threshold }) / (width * height);
    if (!best || part < best.part) best = { part, wanted, differs };
  }
  if (!best) return { result: "error", why: "there is no expected picture of this size" };
  if (best.part <= test.allowed) return { result: "pass" };
  return {
    result: "differs",
    why: `${(100 * best.part).toFixed(3)}% of the pixels, and ${(100 * test.allowed).toFixed(3)}% is allowed`,
    pictures: { wanted: showPixels(best.wanted), got: showPixels(got), differs: showPixels({ ...got, data: best.differs }) },
  };
}
