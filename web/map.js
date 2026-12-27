// The `Map` that a page makes. It passes what the page asks to the WebAssembly, and what comes of it back to the page.

import { Canvas } from "./canvas.js";
import { Downloads } from "./downloads.js";
import { Engine } from "./engine.js";
import { Evented } from "./events.js";

const OPTIONS = ["container", "style", "center", "zoom", "antialias", "pixelRatio", "preserveDrawingBuffer", "trackResize"];
// Options that ask for nothing when they are off.
const OFF = ["attributionControl", "interactive"];

const warn = (what) => console.warn(`Rhumb Map: not supported yet: ${what}`);

/** `[longitude, latitude]` from any of the ways that a page can say it. */
function lonLat(place) {
  const [lon, lat] = (Array.isArray(place) ? place : [place.lng ?? place.lon, place.lat]).map(Number);
  if (!Number.isFinite(lon) || !(Math.abs(lat) <= 90)) throw new Error(`this is not a place on the earth: ${JSON.stringify(place)}`);
  return [lon, lat];
}

export class Map extends Evented {
  #engine;
  #canvas;
  #container;
  #holder;
  #sizes;
  #turn; // the last call of setStyle
  #downloads = new Downloads();
  #frame = 0; // the next drawing that the browser will do
  #styled = false;
  #complete = false; // the last drawing had everything
  #loaded = false;
  #removed = false;

  constructor(options) {
    super();
    for (const [name, value] of Object.entries(options)) {
      const known = OPTIONS.includes(name) || value === undefined || (value === false && OFF.includes(name));
      if (!known) warn(`the option "${name}"`);
    }
    const { container, style, center, zoom, pixelRatio, antialias = false, preserveDrawingBuffer = false, trackResize = true } = options;
    this.#container = typeof container === "string" ? document.getElementById(container) : container;
    if (!(this.#container instanceof HTMLElement)) throw new Error(`there is no container "${container}" on the page`);
    const start = center && lonLat(center);
    this.#engine = new Engine();
    this.#engine.jump(start, zoom);
    this.#container.classList.add("mapboxgl-map");
    if (getComputedStyle(this.#container).position === "static") this.#container.style.position = "relative";
    this.#holder = document.createElement("div");
    this.#holder.className = "mapboxgl-canvas-container";
    this.#container.append(this.#holder);
    this.#canvas = new Canvas(this.#holder, { antialias, pixelRatio, preserveDrawingBuffer });
    this.#canvas.element.addEventListener("webglcontextlost", (event) => event.preventDefault());
    this.#canvas.element.addEventListener("webglcontextrestored", () => {
      this.#canvas.restore();
      this.#engine.renewShapes();
      this.triggerRepaint();
    });
    this.#fit();
    if (trackResize) {
      this.#sizes = new ResizeObserver(() => {
        const { clientWidth, clientHeight } = this.#container;
        const now = this.#canvas.element.style;
        if (now.width !== `${clientWidth}px` || now.height !== `${clientHeight}px`) this.resize();
      });
      this.#sizes.observe(this.#container);
    }
    if (style) this.setStyle(style);
  }

  getCanvas() { return this.#canvas.element; }
  getCanvasContainer() { return this.#holder; }
  getContainer() { return this.#container; }
  isStyleLoaded() { return this.#styled; }
  loaded() { return this.#styled && this.#complete && this.#frame === 0; }

  /** Takes a style, or the address of one. */
  setStyle(style) {
    if (this.#removed) return this;
    this.#downloads.stop();
    this.#styled = false;
    this.#readStyle(style, this.#turn = {});
    return this;
  }

  async #readStyle(style, turn) {
    try {
      // The page can still add listeners after `new Map(...)`, also when the style is there already.
      const json = await (typeof style === "string" ? this.#downloads.text(style) : JSON.stringify(style));
      if (turn !== this.#turn) return;
      const { error, unsupported } = this.#engine.setStyle(json);
      if (error) throw new Error(`cannot use this style: ${error}`);
      this.#canvas.forgetShapes();
      unsupported.forEach(warn);
    } catch (error) {
      if (turn === this.#turn) this.fire("error", { error });
      return;
    }
    this.#styled = true;
    this.triggerRepaint();
    this.fire("style.load");
  }

  resize() {
    if (this.#removed) return this;
    this.#fit();
    // Changing the size clears the canvas, so draw before the browser shows it.
    this.#draw();
    return this.fire("resize");
  }

  triggerRepaint() {
    if (!this.#removed) this.#frame ||= requestAnimationFrame(() => this.#draw());
  }

  remove() {
    if (this.#removed) return;
    this.#removed = true;
    this.#downloads.stop();
    this.#turn = undefined;
    this.#sizes?.disconnect();
    cancelAnimationFrame(this.#frame);
    this.#canvas.remove();
    this.#engine.remove();
    this.#holder.remove();
    this.#container.classList.remove("mapboxgl-map");
    this.fire("remove");
  }

  /** Downloads a part of a map file, and draws again with it. */
  async #bring(number, url, start, end) {
    try {
      const part = await this.#downloads.part(url, start, end);
      if (!part) return;
      this.#engine.give(number, part.whole, part.bytes);
    } catch (error) {
      this.#engine.refuse(number, error.message);
    }
    this.triggerRepaint();
  }

  #fit() {
    this.#canvas.resize(this.#container.clientWidth, this.#container.clientHeight);
  }

  #draw() {
    cancelAnimationFrame(this.#frame);
    this.#frame = 0;
    const { clientWidth, clientHeight } = this.#container;
    const { steps, complete } = this.#engine.draw(clientWidth, clientHeight);
    const { downloads, shapes, problems } = this.#engine.news();
    for (const { number, each, points } of shapes) this.#canvas.addShape(number, each, points);
    this.#canvas.draw(steps);
    this.#complete = complete;
    for (const { number, url, start, end } of downloads) this.#bring(number, url, start, end);
    this.fire("render");
    for (const problem of problems) this.fire("error", { error: new Error(problem) });
    if (!this.#styled || !this.#complete || this.#removed) return;
    if (!this.#loaded) {
      this.#loaded = true;
      this.fire("load");
    }
    if (this.#frame === 0) this.fire("idle");
  }
}
