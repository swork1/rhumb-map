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

/** Starts to watch a map. `show` gets each new summary, in words. */
export function watch(map, canvas, show) {
  let pictures = [];
  let last;
  let moving = false;
  map.on("movestart", () => { moving = true; });
  map.on("moveend", () => { moving = false; });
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
    if (pictures.length % 30 === 0) show(inWords(report(pictures)));
  }

  async function test() {
    const start = map.getZoom();
    pictures = [];
    for (const change of [4, -5, 5, -4]) {
      const end = new Promise((done) => map.once("moveend", done));
      map.easeTo({ zoom: map.getZoom() + change, duration: 2500 });
      await end;
      await new Promise((done) => setTimeout(done, 300));
    }
    map.jumpTo({ zoom: start });
    return send();
  }

  async function send() {
    const told = { ...report(pictures), pictures: pictures.slice(-1500), screen: [innerWidth, innerHeight, devicePixelRatio], browser: navigator.userAgent };
    show(inWords(told));
    await fetch("/speed", { method: "POST", body: JSON.stringify(told) }).catch(() => {});
    return told;
  }
  return { test, send, clear() { pictures = []; } };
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

function inWords({ count, usual, one_in_20, worst, slow, causes }) {
  const main = Object.entries(causes).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([part, time]) => `${part} ${Math.round(time)} ms`).join(", ");
  return `${count} pictures: usually ${usual} ms, 1 in 20 over ${one_in_20}, worst ${worst}. ${slow} were slow${main ? `: ${main}` : ""}`;
}
