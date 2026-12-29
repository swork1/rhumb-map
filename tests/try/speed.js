// Finds out what a slow picture was busy with. It times the parts of the library from outside, so the library has nothing for it.
// `speed.test()` on the page moves the map in a fixed way, so that two versions can be compared.

import { Canvas } from "/web/canvas.js";
import { Engine } from "/web/engine.js";
import { Drawing } from "/web/drawing.js";

// What is timed, and what it is called on the page. A part inside another one counts only once.
const PARTS = [
  [Engine.prototype, "give", "read tile"],
  [Engine.prototype, "prepare", "make shapes"],
  [Engine.prototype, "draw", "work out"],
  [Engine.prototype, "news", "hand over"],
  [Engine.prototype, "goOn", "move"],
  [Engine.prototype, "giveLetter", "letters"],
  [Drawing.prototype, "add", "to graphics card"],
  [Canvas.prototype, "draw", "paint"],
  [Engine.prototype, "setStyle", "read style"],
];
const COLORS = { "read tile": "#d62", "make shapes": "#e9b", "work out": "#36c", "hand over": "#a3c", move: "#888", letters: "#c39", "to graphics card": "#2a7", paint: "#3bc", "read style": "#a80", rest: "#ccc" };
const KEEP = 6000; // Pictures, which is over a minute.

let busy = {};
let inside = false;
for (const [owner, name, called] of PARTS) {
  const real = owner[name];
  owner[name] = function (...given) {
    if (inside) return real.apply(this, given);
    inside = true;
    const start = performance.now();
    try { return real.apply(this, given); } finally {
      busy[called] = (busy[called] ?? 0) + performance.now() - start;
      inside = false;
    }
  };
}

/** Finds out how long the graphics card needs for each picture, where the browser tells it. That is known only some pictures later. */
class Graphics {
  #gl;
  #asks; // what the browser calls this
  #open = [];
  #drawn = 0;
  #times = [];
  #triangles = [];
  #did = new Set();
  #kinds = {}; // the times of pictures that did the same besides drawing
  /** How much of each piece of ground to draw, to find out what that costs. */
  part = 1;
  /** Whether to wait after each picture until the graphics card is done. That is slower, but every browser can measure it. */
  waits = false;

  constructor(gl) {
    this.#gl = gl;
    this.#asks = gl.getExtension("EXT_disjoint_timer_query_webgl2");
    const [draw, follow, self] = [gl.drawElements, Drawing.prototype.follow, this];
    // Only pictures of the ground have smaller copies of themselves, and only nets of the ground are this large.
    for (const [name, what, least] of [["generateMipmap", "paints ground"], ["bufferData", "new heights", 60000]]) {
      const real = gl[name];
      gl[name] = function (...given) {
        if (!least || given[1]?.byteLength > least) self.#did.add(what);
        return real.apply(gl, given);
      };
    }
    gl.drawElements = function (kind, all, ...rest) {
      const count = all > 90000 ? 3 * Math.floor(all * self.part / 3) : all;
      self.#drawn += count / 3;
      return draw.call(gl, kind, count, ...rest);
    };
    Drawing.prototype.follow = function (...given) {
      self.#collect();
      self.#drawn = 0;
      // At most this many at a time, or asking would slow it down.
      const query = self.#asks && !self.waits && self.#open.length < 8 ? gl.createQuery() : undefined;
      if (query) gl.beginQuery(self.#asks.TIME_ELAPSED_EXT, query);
      const start = performance.now();
      try { return follow.apply(this, given); } finally {
        if (self.waits) {
          gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
          const time = performance.now() - start;
          self.#times.push(time);
          if (self.#drawn > 300000) self.#did.add("all triangles");
          (self.#kinds[[...self.#did].sort().join(", ") || "only draws"] ??= []).push(time);
        }
        if (query) { gl.endQuery(self.#asks.TIME_ELAPSED_EXT); self.#open.push(query); }
        self.#triangles.push(self.#drawn);
        self.#did.clear();
      }
    };
  }

  #collect() {
    const gl = this.#gl;
    const isWrong = this.#asks && gl.getParameter(this.#asks.GPU_DISJOINT_EXT);
    while (this.#open.length > 0 && gl.getQueryParameter(this.#open[0], gl.QUERY_RESULT_AVAILABLE)) {
      const query = this.#open.shift();
      if (!isWrong) this.#times.push(gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6);
      gl.deleteQuery(query);
    }
  }

  clear() { [this.#times, this.#triangles, this.#kinds] = [[], [], {}]; }

  /** In milliseconds, and in triangles. Nothing for what is not known. */
  report() {
    const at = (list, part) => { const all = list.toSorted((a, b) => a - b); return all.length ? Math.round(100 * all[Math.floor(part * (all.length - 1))]) / 100 : undefined; };
    return { graphics: at(this.#times, 0.5), graphics_1_in_20: at(this.#times, 0.95), triangles: at(this.#triangles, 0.5), triangles_most: at(this.#triangles, 1),
      kinds: Object.fromEntries(Object.entries(this.#kinds).map(([did, times]) => [did, { count: times.length, usual: at(times, 0.5), one_in_20: at(times, 0.95) }])) };
  }
}

/** Starts to watch a map. `show` gets each new summary, in words. */
export function watch(map, canvas, show) {
  let pictures = [];
  let last;
  let moving = false;
  map.on("movestart", () => { moving = true; });
  map.on("moveend", () => { moving = false; });
  const graphics = new Graphics(map.getCanvas().getContext("webgl2"));
  const pen = canvas.getContext("2d");

  function each(now) {
    if (last !== undefined && moving) {
      pictures.push({ at: Math.round(now), ms: now - last, zoom: map.getZoom(), busy });
      if (pictures.length > KEEP) pictures.shift();
      paint();
    }
    busy = {};
    last = now;
    requestAnimationFrame(each);
  }
  requestAnimationFrame(each);

  /** The last pictures as bars: how long each took, with a color for each part. The line is at 16.7 ms. */
  function paint() {
    if (canvas.offsetParent === null) return;
    const { width, height } = canvas;
    pen.clearRect(0, 0, width, height);
    pictures.slice(-width / 3).forEach(({ ms, busy }, i) => {
      let from = height;
      for (const [part, time] of [...Object.entries(busy), ["rest", ms - total(busy)]]) {
        pen.fillStyle = COLORS[part];
        pen.fillRect(i * 3, from - Math.max(time, 0), 2, Math.max(time, 0));
        from -= Math.max(time, 0);
      }
    });
    pen.fillStyle = "#000";
    pen.fillRect(0, height - 16.7, width, 1);
    if (pictures.length % 30 === 0) show(inWords({ ...report(pictures), ...graphics.report() }));
  }

  async function test() {
    const start = map.getZoom();
    clear();
    for (const change of [4, -5, 5, -4]) {
      const end = new Promise((done) => map.once("moveend", done));
      map.easeTo({ zoom: map.getZoom() + change, duration: 2500 });
      await end;
      await new Promise((done) => setTimeout(done, 300));
    }
    map.jumpTo({ zoom: start });
    return send();
  }

  /** Zooms in several ways of drawing, to find out what the graphics card is busy with. `go` goes to a place of the page, and `only` can name the ways. */
  async function compare(go, only) {
    const kept = [];
    const ratio = devicePixelRatio;
    const settle = () => map.loaded() ? undefined : Promise.race([new Promise((done) => map.once("idle", done)), new Promise((done) => setTimeout(done, 8000))]);
    const zoom = async () => {
      for (const change of [2, -3, 1]) {
        const end = new Promise((done) => map.once("moveend", done));
        map.easeTo({ zoom: map.getZoom() + change, duration: 800 });
        await end;
      }
    };
    const without = (...names) => () => { for (const { id } of map.getStyle().layers) if (names.includes(id)) map.removeLayer(id); };
    graphics.waits = true;
    for (const { name, place, pixels = 1, part = 1, change } of [
      { name: "town", place: "streets" },
      { name: "heat", place: "heat" },
      { name: "buildings", place: "buildings" },
      { name: "photos on hills", place: "hills" },
      { name: "shaded", place: "shaded" },
      { name: "shaded, half the pixels", place: "shaded", pixels: 0.5 },
      { name: "shaded, half the triangles", place: "shaded", part: 0.5 },
      { name: "shaded, no shade", place: "shaded", change: without("shade") },
      { name: "shaded, no lines", place: "shaded", change: without("sides", "roads") },
      { name: "shaded, flat", place: "shaded", change: () => map.setTerrain(null) },
      { name: "town again", place: "streets" },
    ]) {
      if (only && !only.includes(name)) continue;
      show(`${name} ...`);
      go(place);
      await new Promise((done) => map.once("styledata", done).once("render", done));
      change?.();
      Object.defineProperty(window, "devicePixelRatio", { value: ratio * Math.sqrt(pixels), configurable: true });
      map.resize();
      graphics.part = part;
      await settle();
      await zoom(); // Loads what is around.
      await settle();
      clear();
      await zoom();
      kept.push({ name, ...report(pictures), ...graphics.report() });
    }
    delete window.devicePixelRatio;
    Object.assign(graphics, { part: 1, waits: false });
    map.resize();
    clear();
    show(kept.map(({ name, graphics: time }) => `${name}: ${time} ms`).join(" | "));
    await fetch("/speed", { method: "POST", body: JSON.stringify({ compared: kept, screen: [innerWidth, innerHeight, ratio], browser: navigator.userAgent }) }).catch(() => {});
    return kept;
  }

  async function send() {
    const told = { ...report(pictures), ...graphics.report(), pictures: pictures.slice(-1500), screen: [innerWidth, innerHeight, devicePixelRatio], browser: navigator.userAgent };
    show(inWords(told));
    await fetch("/speed", { method: "POST", body: JSON.stringify(told) }).catch(() => {});
    return told;
  }
  function clear() { pictures = []; graphics.clear(); }
  return { test, compare, send, clear };
}

const total = (busy) => Object.values(busy).reduce((sum, time) => sum + time, 0);

function report(pictures) {
  const times = pictures.map(({ ms }) => ms).sort((a, b) => a - b);
  const at = (part) => Math.round(10 * (times[Math.floor(part * (times.length - 1))] ?? 0)) / 10;
  const slow = pictures.filter(({ ms }) => ms > 33).sort((a, b) => b.ms - a.ms);
  const causes = {};
  for (const { ms, busy } of slow) for (const [part, time] of [...Object.entries(busy), ["rest", ms - total(busy)]]) causes[part] = (causes[part] ?? 0) + Math.max(time, 0);
  return { count: pictures.length, usual: at(0.5), one_in_20: at(0.95), one_in_100: at(0.99), worst: at(1), slow: slow.length, causes, worst_ones: slow.slice(0, 8) };
}

function inWords({ count, usual, one_in_20, worst, slow, causes, graphics }) {
  const main = Object.entries(causes).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([part, time]) => `${part} ${Math.round(time)} ms`).join(", ");
  return `${count} pictures: usually ${usual} ms, 1 in 20 over ${one_in_20}, worst ${worst}. ${slow} were slow${main ? `: ${main}` : ""}${graphics === undefined ? "" : `. Graphics card: ${graphics} ms`}`;
}
