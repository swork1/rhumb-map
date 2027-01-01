// Starts the WebAssembly, and passes text and numbers in and out of it. `wasm/exports.blood` has the other side.
// Everything after the start is immediate, because a page may ask a new map something on the next line.

import { isTimeFrozen, now } from "./clock.js";
import { Memory } from "./memory.js";
import { withoutElements } from "./placed.js";
import { sampleEasing } from "./trip.js";
import { doJob, openWorkshop } from "./workshop.js";

const file = new URL("./rhumb-map.wasm", import.meta.url);
const { instance, module } = await WebAssembly.instantiate(await (await fetch(file)).arrayBuffer());
const wasm = instance.exports; // For all maps: browsers have room for only about a hundred of these.
wasm.__wasm_call_ctors?.();
const memory = new Memory(wasm);

// In the order of `pkg/view/motion.blood`.
const EVENTS = ["movestart", "zoomstart", "rotatestart", "pitchstart", "rollstart", "dragstart", "move", "zoom", "rotate", "pitch", "roll", "drag", "dragend", "zoomend", "rotateend", "pitchend", "rollend", "moveend"];
const events = (bits) => EVENTS.filter((_, i) => bits & (1 << i));

/** The two texts of a program of the graphics card, for the corners and for the pixels, and the names of what programs take. */
export function programText(number) {
  return written((...out) => wasm.program_text(number, ...out)).split("\0");
}

/** A text of which `read` tells the length, and which it writes when there is room. */
const written = (read) => memory.text(read(0, 0), read);

const withTexts = (a, b, use) => memory.withText(a, (...first) => memory.withText(b, (...second) => use(...first, ...second)));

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

  /** Goes to a place and a zoom, with a direction on top, tilted, rolled and raised by so much. Without one of them, it stays as it is, or as the style says. Returns the events. */
  jump({ lng = NaN, lat = NaN } = {}, zoom = NaN, bearing = NaN, pitch = NaN, roll = NaN, elevation = NaN) { return this.#events("map_jump", lng, lat, zoom, bearing, pitch, roll, elevation); }
  /** Whether the middle of the screen follows the ground. */
  setCenterClamped(on) { wasm.map_set_center_clamped(this.#map, on ? 1 : 0); }
  /** Whether the edges of the ground hang down to hide gaps between tiles. */
  setSkirts(on) { wasm.map_set_skirts(this.#map, on ? 1 : 0); }

  /** Puts the eye at a place on the square map of the world. */
  putEye({ x, y, z }, bearing, pitch, { width, height }) { return this.#events("map_put_eye", x, y, z, bearing, pitch, width, height); }
  cameraFromTo(from, fh, to, th, { width, height }) {
    return callDoubles([], 5, (_at, _len, out, outLen) => wasm.map_camera_from_to(this.#map, from.lng, from.lat, fh, to.lng, to.lat, th, width, height, out, outLen));
  }

  /** Keeps `[top, right, bottom, left]` pixels free. The next `jump` tells the events. */
  pad(edges) { wasm.map_pad(this.#map, ...edges); }
  limitZoom(least = NaN, most = NaN) { wasm.map_limit_zoom(this.#map, least, most); }
  setTurning(snap, ...ons) { wasm.map_set_turning(this.#map, snap, ...ons); }
  limitPitch(least = NaN, most = NaN) { wasm.map_limit_pitch(this.#map, least, most); }
  setSight(angle) { wasm.map_set_sight(this.#map, angle); }
  setZoomSnap(snap) { wasm.map_set_zoom_snap(this.#map, snap); }
  setZoomSnapOffset(offset) { wasm.map_set_zoom_snap_offset(this.#map, offset); }
  setSpeeds(turn, tilt) { wasm.map_set_speeds(this.#map, turn, tilt); }
  setInertia(on) { wasm.map_set_inertia(this.#map, on ? 1 : 0); }
  stepZoom(steps, { width, height }) { return wasm.map_zoom_step(this.#map, steps, width, height); }
  adjust(center, zoom = NaN, bearing = NaN, pitch = NaN, roll = NaN, elevation = NaN) { return this.#events("map_adjust", center ? center.lng : NaN, center ? center.lat : NaN, zoom, bearing, pitch, roll, elevation); }

  /** Keeps the map inside `[west, south, east, north]`, if there is one. */
  limitPlace(area = [NaN, NaN, NaN, NaN], copies = true, { width, height } = { width: 0, height: 0 }) { wasm.map_limit_place(this.#map, ...area, copies ? 1 : 0, width, height); }

  /** Whether fingers tilt the map, and whether the mouse tilts and turns it. */
  setTilting(fingers, mouse, turns) { wasm.map_set_tilting(this.#map, fingers ? 1 : 0, mouse ? 1 : 0, turns ? 1 : 0); }

  /** Whether the map moves now because of "dragPan", or another of these. */
  isActive(name) { return (wasm.map_active(this.#map) & (1 << ["dragPan", "dragRotate", "touchZoomRotate", "touchPitch", "scrollZoom", "doubleClickZoom"].indexOf(name))) !== 0; }

  setDragging(drags, taps) { wasm.map_set_dragging(this.#map, drags ? 1 : 0, taps ? 1 : 0); }
  setGlide({ linearity = 0.3, maxSpeed = 1400, deceleration = 2500, easing } = {}) {
    callDoubles(sampleEasing(easing), 0, (at, len) => wasm.map_set_glide(this.#map, linearity, maxSpeed, deceleration, at, len));
  }

  /** Starts a movement: what `readTrip` gives. Returns the events. */
  go(trip, { width, height }) { return events(memory.withText(JSON.stringify(trip), (at, size) => wasm.map_go(this.#map, at, size, width, height))); }

  /** Stops all movements. Returns the events. */
  stop() { return this.#events("map_stop"); }

  /** `[longitude, latitude, zoom]` to see an area: what `readFit` gives. `undefined` when there is no room for it. */
  fit(given, { width, height }) { return callDoubles(given, 3, (at, len, out, outLen) => wasm.map_fit(this.#map, at, len, width, height, out, outLen)); }

  /** `what` is "down" for the mouse, "finger", "move", "up", "lost", "turn", "roll", or "touch" for a finger that does not move the map alone. */
  finger(what, id, x, y, time, { width, height }) {
    wasm.map_finger(this.#map, ["down", "move", "up", "lost", "turn", "touch", "finger", "roll"].indexOf(what), id, x, y, time, width, height);
  }

  wheel(x, y, turn, unit, fine) { wasm.map_wheel(this.#map, x, y, turn, unit, fine ? 1 : 0); }

  /** Moves the map on by itself if it does that. Returns the events since the last time. */
  goOn(time, { width, height }) { return this.#events("map_go_on", isTimeFrozen() ? now() : time, width, height); }

  /** `[longitude, latitude, zoom, least zoom, most zoom, zoom that it is on its way to, bearing, pitch, least pitch, most pitch, then the room at the top, right, bottom and left, then elevation, roll, and whether the middle follows the ground]` */
  where({ width, height }) { return this.#map === undefined ? this.#last : this.#doubles("map_where", 21, width, height); }

  /** Returns `{ error, unsupported }`: why the style was refused, or "", and what cannot be drawn yet. */
  setStyle(json, base = "", state = {}) {
    const length = memory.withText(json, (at, size) => memory.withText(base, (b, bSize) => memory.withText(JSON.stringify(state), (s, sSize) => wasm.map_set_style(this.#map, at, size, b, bSize, s, sSize) >>> 0)));
    return this.#answer(length);
  }

  /** Changes the style: `call` is the name of one of the page's calls, then what it was given. The answer is like that above. */
  change(...call) { return this.#ask("map_change", call); }

  /** The "style", a "layer" or "source" of it with this id, the "credits" of its sources, the "state" that the page gave it, or that of a "feature". `undefined` when it is not there. */
  written(what, id = "") {
    if (this.#map === undefined) return undefined; // The map is gone, but pages may still ask while they clean up.
    const length = this.#withText("map_text", id, ["style", "layer", "source", "credits", "state", "feature", "waiting", "sources", "order"].indexOf(what)) >>> 0;
    return length > 0 ? this.#answer(length) : undefined;
  }

  /** Does something with an image, as `View.image` in `pkg/view/sheets.blood` says. Returns the answer. */
  image(what, name = "", about = {}) {
    const { error, value } = this.#ask("map_image", [what, name, JSON.stringify(about)]);
    if (error) throw new Error(`the image "${name}" ${error}`);
    return value;
  }

  /** What is drawn in a place, as `pkg/view/query/query.blood` says: a list, or a text that says what is wrong with the question. */
  query(question, { width, height }) {
    const text = this.#text(memory.withText(JSON.stringify(question, withoutElements), (at, size) => wasm.map_query(this.#map, at, size, width, height)) >>> 0);
    return text ? JSON.parse(text) : [];
  }

  /** The same for all that is in a source: `{ source, sourceLayer, filter }`. */
  querySource(question, { width, height }) { return this.#ask("map_query_source", question, width, height); }

  /** `[longitude, latitude]` of a point of the screen. */
  place(x, y, { width, height }) { return this.#doubles("map_place", 2, x, y, width, height); }
  onSurface(x, y, { width, height }) { return wasm.map_on_surface(this.#map, x, y, width, height) === 1; }

  /** `[x, y]` of a place on the earth. */
  point({ lng, lat }, { width, height }) { return this.#doubles("map_point", 2, lng, lat, width, height); }

  /** Whether higher ground hides what is drawn so many pixels above a place. */
  covered({ lng, lat }, higher, { width, height }) { return wasm.map_covered(this.#map, lng, lat, higher, width, height) === 1; }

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

  /** Whether to show the padding, the room of icons and words, the tiles, and how often each pixel is drawn. */
  showHelps(...which) { wasm.map_show_helps(this.#map, ...which); }

  /** How long icons and words take to come or go, in milliseconds. */
  fade(duration) { wasm.map_fade(this.#map, duration); }

  /** Whether any did in the last drawing, so another has to follow. */
  isFading() { return wasm.map_fading(this.#map) === 1; }

  /** `{ downloads, jobs, shapes, gone, gone_pictures, missing_images, unsupported, problems }` since the last time. `wasm/exports.blood` says what is in them. */
  news() {
    const length = wasm.map_news(this.#map) >>> 0;
    if (length === 0) return { downloads: [], jobs: [], shapes: [], gone: [], gone_pictures: [], cancel: [], missing_images: [], unsupported: [], problems: [], warnings: [], tile_errors: [] };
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

  /** Says that the shapes of a job are on the graphics card. Returns false when nobody needs them any more. */
  giveJob(number, answer) { return this.#withText("map_give_job", answer, BigInt(number)) === 1; }

  /** Says that there will soon be shapes to make. */
  expectWork() {
    try { openWorkshop(module); } catch { /* `work` finds out, and does without. */ }
  }

  /** Makes all shapes again, for a graphics card that lost them. */
  renewShapes() { wasm.map_renew_shapes(this.#map); }

  /** Brings the bytes of a download, whether they are the whole file, and when a tile expires. */
  give(download, whole, bytes, expires = 0) { this.#withBytes("map_give", bytes, BigInt(download), whole ? 1 : 0, expires); }

  /** Says that a picture was downloaded, its size, and when a tile expires. */
  givePicture(download, { width, height }, expires = 0) { wasm.map_give_picture(this.#map, BigInt(download), width, height, expires); }

  /** Brings the pixels of a picture of heights, and when its tile expires. */
  giveHeights(download, { width, height, data }, expires = 0) { this.#withBytes("map_give_heights", data, BigInt(download), width, height, expires); }

  /** The pitch above which photos are filtered sharply, in degrees. */
  setAnisotropic(pitch) {
    const error = wasm.map_set_anisotropic(this.#map, pitch);
    if (error) throw new Error(`anisotropicFilterPitch must be ${error === 1 ? "less than or equal to 180" : "greater than or equal to 0"}`);
  }

  /** When a tile expires, from two headers of its answer, in milliseconds since the page started. 0 for never. */
  expiry(control, expires, tile, refresh) {
    return withTexts(control ?? "", expires ?? "", (...both) => wasm.cache_expiry(...both, Date.now(), performance.now(), tile ? 1 : 0, refresh ? 1 : 0));
  }

  /** When the next tile expires that had not at the time of the last frame, or 0 when none does. */
  nextExpiry() { return wasm.map_next_expiry(this.#map); }

  /** What a custom layer gets to draw with: the main matrix, and as its fields the rest that `Camera.put_custom` says. */
  customCamera({ width, height }) {
    const all = memory.doubles(51, (at, size) => wasm.map_custom_camera(this.#map, width, height, at, size));
    const mainMatrix = all.slice(32, 48);
    return Object.assign(mainMatrix, {
      defaultProjectionData: { mainMatrix, fallbackMatrix: mainMatrix },
      modelViewProjectionMatrix: all.slice(16, 32), projectionMatrix: all.slice(0, 16),
      nearZ: all[48], farZ: all[49], fov: all[50],
    });
  }

  /** The width, unit name and number of a scale bar that is at most `width` pixels wide. */
  scaleBar(meters, width, unit) {
    return memory.withText(unit, (...name) => written((...out) => wasm.scale_bar(meters, width, ...name, ...out))).split("\0");
  }

  /** What a map says to people, by name. */
  words() { return JSON.parse(written(wasm.ui_words)); }

  /** The place in the address of a page, for `jumpTo`, or `undefined`. */
  hashRead(hash, start) {
    const text = withTexts(hash, start, (...both) => written((...out) => wasm.hash_read(...both, ...out)));
    if (!text) return undefined;
    const [zoom, lat, lng, bearing, pitch] = JSON.parse(text);
    return { center: [lng, lat], zoom, bearing, pitch };
  }

  /** The address of a page with a place in it, or without its own part when there is no place. */
  hashWrite(hash, start, zoom = NaN, lng = 0, lat = 0, bearing = 0, pitch = 0) {
    return withTexts(hash, start, (...both) => written((...out) => wasm.hash_write(...both, zoom, lng, lat, bearing, pitch, ...out)));
  }

  /** How high a place is in meters, as it is drawn or as it is. NaN when that is not known. */
  height({ lng, lat }, exaggerated) { return wasm.map_height(this.#map, lng, lat, exaggerated ? 1 : 0); }

  /** Brings a letter that was drawn: what `drawLetter` gives. */
  giveLetter(number, { filled, width, height, left, top, advance }) { this.#withBytes("map_give_letter", filled, BigInt(number), width, height, left, top, advance); }

  /** Brings where the words of a text that does not write spaces may break. */
  giveSegments(number, segmented) { this.#withText("map_give_segments", segmented, BigInt(number)); }

  /** Which fonts of the device to use for all letters, and for Chinese, Japanese and Korean. "" for none. The next style gets them. */
  chooseFonts(everything, ideographs) { this.#withText("map_choose_fonts", JSON.stringify([everything, ideographs])); }

  /** Whether icons and words leave out only those of their own source that they would touch. */
  keepApart(sources) { wasm.map_keep_apart(this.#map, sources ? 1 : 0); }

  /** Says why a download did not come. */
  refuse(download, why) { this.#withText("map_refuse", why, BigInt(download)); }

  #events(name, ...args) { return events(wasm[name](this.#map, ...args)); }
  #doubles(name, count, ...args) { return memory.doubles(count, (at, size) => wasm[name](this.#map, ...args, at, size)); }
  #withBytes(name, bytes, ...args) { return memory.withBytes(bytes, (at, size) => wasm[name](this.#map, ...args, at, size)); }
  #withText(name, text, ...args) { return memory.withText(text, (at, size) => wasm[name](this.#map, ...args, at, size)); }
  #ask(name, value, ...args) { return this.#answer(memory.withText(JSON.stringify(value, withoutElements), (at, size) => wasm[name](this.#map, at, size, ...args)) >>> 0); }
  #answer(length) { return JSON.parse(this.#text(length)); }
  #text(length) { return memory.text(length, (at, size) => wasm.map_answer(this.#map, at, size)); }
}
