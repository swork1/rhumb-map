// Starts the WebAssembly, and passes text and numbers in and out of it. `wasm/exports.blood` has the other side.
// Everything after the start is immediate, because a page may ask a new map something on the next line.

const file = new URL("./rhumb-map.wasm", import.meta.url);
const { instance } = await WebAssembly.instantiate(await (await fetch(file)).arrayBuffer());
const wasm = instance.exports; // For all maps: browsers have room for only about a hundred of these.
wasm.__wasm_call_ctors?.();

// In the order of `pkg/view/motion.blood`.
const EVENTS = ["movestart", "zoomstart", "dragstart", "move", "zoom", "drag", "dragend", "zoomend", "moveend"];
const events = (bits) => EVENTS.filter((_, i) => bits & (1 << i));

/** The part of one map that is in the WebAssembly. */
export class Engine {
  #map;

  constructor() {
    this.#map = wasm.map_new();
  }

  /** Forgets the map. After this, nothing else here may be called. */
  remove() {
    wasm.map_remove(this.#map);
  }

  /** Goes to a place and a zoom. Without one of them, it stays as it is, or as the style says. Returns the events. */
  jump({ lng = NaN, lat = NaN } = {}, zoom = NaN) {
    return events(wasm.map_jump(this.#map, lng, lat, zoom));
  }

  limitZoom(least = NaN, most = NaN) {
    wasm.map_limit_zoom(this.#map, least, most);
  }

  /** Starts a movement: what `readTrip` gives. Returns the events. */
  go(trip, { width, height }) {
    return events(this.#withText(JSON.stringify(trip), (at, size) => wasm.map_go(this.#map, at, size, width, height)));
  }

  /** Stops all movements. Returns the events. */
  stop() { return events(wasm.map_stop(this.#map)); }

  /** `[longitude, latitude, zoom]` to see an area: what `readFit` gives. `undefined` when there is no room for it. */
  fit(given, { width, height }) {
    return this.#withMemory(8 * (given.length + 3), (at) => {
      new Float64Array(wasm.memory.buffer, at, given.length).set(given);
      const out = at + 8 * given.length;
      if (wasm.map_fit(this.#map, at, given.length, width, height, out, 3) === 0) return undefined;
      return [...new Float64Array(wasm.memory.buffer, out, 3)];
    });
  }

  /** `what` is "down", "move", "up" or "lost". */
  finger(what, id, x, y, time, { width, height }) {
    wasm.map_finger(this.#map, ["down", "move", "up", "lost"].indexOf(what), id, x, y, time, width, height);
  }

  wheel(x, y, turn, unit, fine) {
    wasm.map_wheel(this.#map, x, y, turn, unit, fine ? 1 : 0);
  }

  /** Moves the map on by itself if it does that. Returns the events since the last time. */
  goOn(time, { width, height }) {
    return events(wasm.map_go_on(this.#map, time, width, height));
  }

  /** `[longitude, latitude, zoom, least zoom, most zoom, zoom that it is on its way to]` */
  where({ width, height }) {
    return this.#withMemory(48, (at) => {
      wasm.map_where(this.#map, width, height, at, 6);
      return [...new Float64Array(wasm.memory.buffer, at, 6)];
    });
  }

  /** Returns `{ error, unsupported }`: why the style was refused, or "", and what cannot be drawn yet. */
  setStyle(json, base = "") {
    const length = this.#withText(json, (at, size) => this.#withText(base, (b, bSize) => wasm.map_set_style(this.#map, at, size, b, bSize) >>> 0));
    return this.#answer(length);
  }

  /** Changes the style: `call` is the name of one of the page's calls, then what it was given. The answer is like that above. */
  change(...call) {
    return this.#answer(this.#withText(JSON.stringify(call), (at, size) => wasm.map_change(this.#map, at, size) >>> 0));
  }

  /** The "style", a "layer" or "source" of it with this id, or the "credits" of its sources. `undefined` when it is not there. */
  written(what, id = "") {
    const length = this.#withText(id, (at, size) => wasm.map_text(this.#map, ["style", "layer", "source", "credits"].indexOf(what), at, size) >>> 0);
    return length > 0 ? this.#answer(length) : undefined;
  }

  /** Does something with an image, as `View.image` in `pkg/view/sheets.blood` says. Returns the answer. */
  image(what, name = "", about = {}) {
    const call = JSON.stringify([what, name, JSON.stringify(about)]);
    const { error, value } = this.#answer(this.#withText(call, (at, size) => wasm.map_image(this.#map, at, size) >>> 0));
    if (error) throw new Error(`the image "${name}" ${error}`);
    return value;
  }

  /** What is drawn in a place, as `pkg/view/query.blood` says: a list, or a text that says what is wrong with the question. */
  query(question, { width, height }) {
    return this.#answer(this.#withText(JSON.stringify(question), (at, size) => wasm.map_query(this.#map, at, size, width, height) >>> 0));
  }

  /** `[longitude, latitude]` of a point of the screen. */
  place(x, y, { width, height }) {
    return this.#pair((at) => wasm.map_place(this.#map, x, y, width, height, at, 2));
  }

  /** `[x, y]` of a place on the earth. */
  point({ lng, lat }, { width, height }) {
    return this.#pair((at) => wasm.map_point(this.#map, lng, lat, width, height, at, 2));
  }

  /** Makes shapes for at most about so many milliseconds. Returns whether there may be more to make. */
  prepare({ width, height }, time) {
    const end = performance.now() + time;
    while (wasm.map_prepare(this.#map, width, height) === 1) if (performance.now() > end) return true;
    return false;
  }

  /** The steps to draw on a screen of this size, and whether nothing in it is still on its way. Read `news` first. */
  draw({ width, height }, ratio = 1) {
    const count = wasm.map_draw(this.#map, width, height, ratio);
    return { complete: count > 0, steps: this.#numbers(Math.abs(count), (at, size) => wasm.map_steps(this.#map, at, size)) };
  }

  /** How long icons and words take to come or go, in milliseconds. */
  fade(duration) { wasm.map_fade(this.#map, duration); }

  /** Whether any did in the last drawing, so another has to follow. */
  isFading() { return wasm.map_fading(this.#map) === 1; }

  /** `{ downloads, shapes, gone, gone_pictures, missing_images, unsupported, problems }` since the last time. `wasm/exports.blood` says what is in them. */
  news() {
    const length = wasm.map_news(this.#map) >>> 0;
    if (length === 0) return { downloads: [], shapes: [], gone: [], gone_pictures: [], cancel: [], missing_images: [], unsupported: [], problems: [] };
    const news = this.#answer(length);
    const shapes = news.shapes.map(({ number, each, length }) => ({
      number, each, points: this.#numbers(length, (at, size) => wasm.map_shape(this.#map, BigInt(number), at, size)),
    }));
    return { ...news, shapes };
  }

  /** Makes all shapes again, for a graphics card that lost them. */
  renewShapes() {
    wasm.map_renew_shapes(this.#map);
  }

  /** Brings the bytes of a download, and whether they are the whole file. */
  give(download, whole, bytes) {
    this.#withBytes(bytes, (at, size) => wasm.map_give(this.#map, BigInt(download), whole ? 1 : 0, at, size));
  }

  /** Says that a picture was downloaded, and its size. */
  givePicture(download, { width, height }) {
    wasm.map_give_picture(this.#map, BigInt(download), width, height);
  }

  /** Brings a letter that was drawn: what `drawLetter` gives. */
  giveLetter(number, { filled, width, height, left, top, advance }) {
    this.#withBytes(filled, (at, size) => wasm.map_give_letter(this.#map, BigInt(number), width, height, left, top, advance, at, size));
  }

  /** Which fonts of the device to use for all letters, and for Chinese, Japanese and Korean. "" for none. The next style gets them. */
  chooseFonts(everything, ideographs) {
    this.#withText(JSON.stringify([everything, ideographs]), (at, size) => wasm.map_choose_fonts(this.#map, at, size));
  }

  /** Whether icons and words leave out only those of their own source that they would touch. */
  keepApart(sources) { wasm.map_keep_apart(this.#map, sources ? 1 : 0); }

  /** Says why a download did not come. */
  refuse(download, why) {
    this.#withText(why, (at, size) => wasm.map_refuse(this.#map, BigInt(download), at, size));
  }

  #answer(length) {
    return this.#withMemory(length, (at) => {
      wasm.map_answer(this.#map, at, length);
      return JSON.parse(new TextDecoder().decode(new Uint8Array(wasm.memory.buffer, at, length)));
    });
  }

  /** The two numbers that `write` leaves in the memory. */
  #pair(write) {
    return this.#withMemory(16, (at) => {
      write(at);
      return [...new Float64Array(wasm.memory.buffer, at, 2)];
    });
  }

  /** A copy of the numbers that `write` leaves in the memory. */
  #numbers(count, write) {
    return this.#withMemory(4 * count, (at) => {
      write(at, count);
      return new Float32Array(wasm.memory.buffer, at, count).slice();
    });
  }

  #withText(text, use) {
    return this.#withBytes(new TextEncoder().encode(text), use);
  }

  #withBytes(bytes, use) {
    return this.#withMemory(bytes.length, (at) => {
      new Uint8Array(wasm.memory.buffer, at, bytes.length).set(bytes);
      return use(at, bytes.length);
    });
  }

  /** Lends some memory of the WebAssembly to `use`. It can move when it grows, so make views of it only when needed. */
  #withMemory(size, use) {
    const room = Math.max(size, 1);
    const at = wasm.blood_alloc(room, 16) >>> 0;
    if (at === 0) throw new RangeError("out of memory");
    try {
      return use(at);
    } finally {
      wasm.blood_free(at, room);
    }
  }
}
