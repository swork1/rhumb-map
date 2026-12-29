// Starts the WebAssembly, and passes text and numbers in and out of it. `wasm/exports.blood` has the other side.
// Everything after the start is immediate, because a page may ask a new map something on the next line.

import { Memory } from "./memory.js";
import { withoutElements } from "./placed.js";
import { doJob, openWorkshop } from "./workshop.js";

const file = new URL("./rhumb-map.wasm", import.meta.url);
const { instance, module } = await WebAssembly.instantiate(await (await fetch(file)).arrayBuffer());
const wasm = instance.exports; // For all maps: browsers have room for only about a hundred of these.
wasm.__wasm_call_ctors?.();
const memory = new Memory(wasm);

// In the order of `pkg/view/motion.blood`.
const EVENTS = ["movestart", "zoomstart", "rotatestart", "pitchstart", "dragstart", "move", "zoom", "rotate", "pitch", "drag", "dragend", "zoomend", "rotateend", "pitchend", "moveend"];
const events = (bits) => EVENTS.filter((_, i) => bits & (1 << i));

/** The two texts of a program of the graphics card, for the corners and for the pixels, and the names of what programs take. */
export function programText(number) {
  const read = (to, room) => wasm.program_text(number, to, room);
  return memory.text(read(0, 0), read).split("\0");
}

/** Runs a stateless numeric helper in `wasm/page.blood`. */
export function pageMath(op, input, count) {
  return callDoubles(input, count, (at, len, out, outLen) => wasm.page_math(op, at, len, out, outLen));
}

function callDoubles(input, count, use) {
  return memory.lend(8 * (input.length + count), (at) => {
    new Float64Array(wasm.memory.buffer, at, input.length).set(input);
    const out = at + 8 * input.length;
    return use(at, input.length, out, count) === 1 ? [...new Float64Array(wasm.memory.buffer, out, count)] : undefined;
  });
}

/** The part of one map that is in the WebAssembly. */
export class Engine {
  #map;
  #last; // where it was when it went

  constructor() {
    this.#map = wasm.map_new();
    wasm.map_send_jobs(this.#map, 1);
  }

  /** Forgets the map. After this, only `written` and `where` may be called. */
  remove(size) {
    this.#last = this.where(size);
    wasm.map_remove(this.#map);
    this.#map = undefined;
  }

  /** Calls a `wasm` function on this map handle directly, or decodes event bits / passes text or bytes / reads doubles. */
  call(name, ...args) { return wasm[name](this.#map, ...args); }
  events(name, ...args) { return events(wasm[name](this.#map, ...args)); }
  doubles(name, count, ...args) { return memory.doubles(count, (at, size) => wasm[name](this.#map, ...args, at, size)); }
  withBytes(name, bytes, ...args) { return memory.withBytes(bytes, (at, size) => wasm[name](this.#map, ...args, at, size)); }
  withText(name, text, ...args) { return memory.withText(text, (at, size) => wasm[name](this.#map, ...args, at, size)); }

  cameraFromTo(from, fh, to, th, { width, height }) {
    return callDoubles([], 5, (_at, _len, out, outLen) => wasm.map_camera_from_to(this.#map, from.lng, from.lat, fh, to.lng, to.lat, th, width, height, out, outLen));
  }

  setGlide({ linearity = 0.3, maxSpeed = 1400, deceleration = 2500, easing } = {}) {
    const curve = easing ? Array.from({ length: 101 }, (_, i) => easing(i / 100)) : [];
    memory.lend(curve.length * 8, (at) => { new Float64Array(wasm.memory.buffer, at, curve.length).set(curve); wasm.map_set_glide(this.#map, linearity, maxSpeed, deceleration, at, curve.length); });
  }

  /** Starts a movement: what `readTrip` gives. Returns the events. */
  go(trip, { width, height }) {
    return events(memory.withText(JSON.stringify(trip), (at, size) => wasm.map_go(this.#map, at, size, width, height)));
  }

  /** `[longitude, latitude, zoom]` to see an area: what `readFit` gives. `undefined` when there is no room for it. */
  fit(given, { width, height }) {
    return callDoubles(given, 3, (at, len, out, outLen) => wasm.map_fit(this.#map, at, len, width, height, out, outLen));
  }

  /** `what` is "down" for the mouse, "finger", "move", "up", "lost", "turn", or "touch" for a finger that does not move the map alone. */
  finger(what, id, x, y, time, { width, height }) {
    wasm.map_finger(this.#map, ["down", "move", "up", "lost", "turn", "touch", "finger"].indexOf(what), id, x, y, time, width, height);
  }

  /** Moves the map on by itself if it does that. Returns the events since the last time. */
  goOn(time, { width, height }) {
    return events(wasm.map_go_on(this.#map, time, width, height));
  }

  /** `[longitude, latitude, zoom, least zoom, most zoom, zoom that it is on its way to, bearing, pitch, least pitch, most pitch, then the room at the top, right, bottom and left]` */
  where({ width, height }) {
    if (this.#map === undefined) return this.#last;
    return memory.doubles(19, (at, size) => wasm.map_where(this.#map, width, height, at, size));
  }

  /** Returns `{ error, unsupported }`: why the style was refused, or "", and what cannot be drawn yet. */
  setStyle(json, base = "", state = {}) {
    const length = memory.withText(json, (at, size) => memory.withText(base, (b, bSize) => memory.withText(JSON.stringify(state), (s, sSize) => wasm.map_set_style(this.#map, at, size, b, bSize, s, sSize) >>> 0)));
    return this.#answer(length);
  }

  /** Changes the style: `call` is the name of one of the page's calls, then what it was given. The answer is like that above. */
  change(...call) { return this.#ask(call, wasm.map_change, withoutElements); }

  /** The "style", a "layer" or "source" of it with this id, the "credits" of its sources, the "state" that the page gave it, or that of a "feature". `undefined` when it is not there. */
  written(what, id = "") {
    if (this.#map === undefined) return undefined; // The map is gone, but pages may still ask while they clean up.
    const length = this.withText("map_text", id, ["style", "layer", "source", "credits", "state", "feature", "waiting", "sources"].indexOf(what)) >>> 0;
    return length > 0 ? this.#answer(length) : undefined;
  }

  /** Does something with an image, as `View.image` in `pkg/view/sheets.blood` says. Returns the answer. */
  image(what, name = "", about = {}) {
    const { error, value } = this.#ask([what, name, JSON.stringify(about)], wasm.map_image);
    if (error) throw new Error(`the image "${name}" ${error}`);
    return value;
  }

  /** What is drawn in a place, as `pkg/view/query/query.blood` says: a list, or a text that says what is wrong with the question. */
  query(question, { width, height }) { return this.#ask(question, (m, at, size) => wasm.map_query(m, at, size, width, height)); }

  /** The same for all that is in a source: `{ source, sourceLayer, filter }`. */
  querySource(question, { width, height }) { return this.#ask(question, (m, at, size) => wasm.map_query_source(m, at, size, width, height)); }

  /** Makes shapes for at most about so many milliseconds. Returns whether there may be more to make. */
  prepare({ width, height }, time) {
    const end = performance.now() + time;
    while (wasm.map_prepare(this.#map, width, height) === 1) if (performance.now() > end) return true;
    return false;
  }

  /** What to draw on a screen of this size, as `drawing.js` reads it, and whether nothing in it is still on its way. Read `news` first. */
  draw({ width, height }, ratio = 1) {
    const count = wasm.map_draw(this.#map, width, height, ratio);
    return { complete: count > 0, calls: memory.numbers(Math.abs(count), (at, size) => wasm.map_calls(this.#map, at, size)) };
  }

  /** `{ downloads, jobs, shapes, gone, gone_pictures, missing_images, unsupported, problems }` since the last time. `wasm/exports.blood` says what is in them. */
  news() {
    const length = wasm.map_news(this.#map) >>> 0;
    if (length === 0) return { downloads: [], jobs: [], shapes: [], gone: [], gone_pictures: [], cancel: [], missing_images: [], unsupported: [], problems: [], tile_errors: [] };
    const news = this.#answer(length);
    const shapes = news.shapes.filter(({ length }) => length > 0).map(({ number, each, length, order }) => ({
      number, each, points: memory.numbers(length, (at, size) => wasm.map_shape(this.#map, BigInt(number), at, size)),
      order: memory.order(order, length / each, (at, size) => wasm.map_order(this.#map, BigInt(number), at, size)),
    }));
    const jobs = news.jobs.map(({ number, length }) => ({ number, job: memory.bytes(length, (at, size) => wasm.map_job(this.#map, BigInt(number), at, size)) }));
    return { ...news, jobs, shapes };
  }

  /** Has shapes made in the other thread: `{ answer, shapes }`. Without one there is nothing, and the map makes them itself. */
  async work(job) {
    try {
      return await doJob(module, job);
    } catch {
      if (this.#map !== undefined) wasm.map_send_jobs(this.#map, 0);
    }
  }

  /** Says that there will soon be shapes to make. */
  expectWork() {
    try { openWorkshop(module); } catch { /* `work` finds out, and does without. */ }
  }

  /** Brings the bytes of a download, and whether they are the whole file. */
  give(download, whole, bytes) { this.withBytes("map_give", bytes, BigInt(download), whole ? 1 : 0); }

  /** Brings a letter that was drawn: what `drawLetter` gives. */
  giveLetter(number, { filled, width, height, left, top, advance }) {
    this.withBytes("map_give_letter", filled, BigInt(number), width, height, left, top, advance);
  }

  #ask(value, use, replacer) { return this.#answer(memory.withText(JSON.stringify(value, replacer), (at, size) => use(this.#map, at, size)) >>> 0); }
  #answer(length) { return JSON.parse(memory.text(length, (at, size) => wasm.map_answer(this.#map, at, size))); }
}
