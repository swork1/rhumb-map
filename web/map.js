// The `Map` that a page makes. It passes what the page asks to the WebAssembly, and what comes of it back to the page.

import { Canvas } from "./canvas.js";
import { Engine } from "./engine.js";
import { Evented } from "./events.js";

const OPTIONS = ["container", "style", "zoom", "antialias", "pixelRatio", "preserveDrawingBuffer", "trackResize"];
// Options that ask for nothing when they are off.
const OFF = ["attributionControl", "interactive"];

const warn = (what) => console.warn(`Rhumb Map: not supported yet: ${what}`);

export class Map extends Evented {
  #engine;
  #canvas;
  #container;
  #holder;
  #sizes;
  #download; // the style that is on its way
  #frame = 0; // the next drawing that the browser will do
  #styled = false;
  #loaded = false;
  #removed = false;

  constructor(options) {
    super();
    for (const [name, value] of Object.entries(options)) {
      const known = OPTIONS.includes(name) || value === undefined || (value === false && OFF.includes(name));
      if (!known) warn(`the option "${name}"`);
    }
    const { container, style, zoom, pixelRatio, antialias = false, preserveDrawingBuffer = false, trackResize = true } = options;
    this.#container = typeof container === "string" ? document.getElementById(container) : container;
    if (!(this.#container instanceof HTMLElement)) throw new Error(`there is no container "${container}" on the page`);
    this.#engine = new Engine(zoom);
    this.#container.classList.add("mapboxgl-map");
    if (getComputedStyle(this.#container).position === "static") this.#container.style.position = "relative";
    this.#holder = document.createElement("div");
    this.#holder.className = "mapboxgl-canvas-container";
    this.#container.append(this.#holder);
    this.#canvas = new Canvas(this.#holder, { antialias, pixelRatio, preserveDrawingBuffer });
    this.#canvas.element.addEventListener("webglcontextlost", (event) => event.preventDefault());
    this.#canvas.element.addEventListener("webglcontextrestored", () => this.triggerRepaint());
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
  loaded() { return this.#styled && this.#frame === 0; }

  /** Takes a style, or the address of one. */
  setStyle(style) {
    if (this.#removed) return this;
    this.#download?.abort();
    this.#download = new AbortController();
    this.#styled = false;
    this.#readStyle(style, this.#download.signal);
    return this;
  }

  async #readStyle(style, signal) {
    try {
      // The page can still add listeners after `new Map(...)`, also when the style is there already.
      const json = await (typeof style === "string" ? download(style, signal) : JSON.stringify(style));
      if (signal.aborted) return;
      const { error, unsupported } = this.#engine.setStyle(json);
      if (error) throw new Error(`cannot use this style: ${error}`);
      unsupported.forEach(warn);
    } catch (error) {
      if (!signal.aborted) this.fire("error", { error });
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
    this.#download?.abort();
    this.#sizes?.disconnect();
    cancelAnimationFrame(this.#frame);
    this.#canvas.remove();
    this.#engine.remove();
    this.#holder.remove();
    this.#container.classList.remove("mapboxgl-map");
    this.fire("remove");
  }

  #fit() {
    this.#canvas.resize(this.#container.clientWidth, this.#container.clientHeight);
  }

  #draw() {
    cancelAnimationFrame(this.#frame);
    this.#frame = 0;
    this.#canvas.draw(this.#engine.background());
    this.fire("render");
    if (!this.#styled || this.#removed) return;
    if (!this.#loaded) {
      this.#loaded = true;
      this.fire("load");
    }
    if (this.#frame === 0) this.fire("idle");
  }
}

async function download(address, signal) {
  const answer = await fetch(address, { signal });
  if (!answer.ok) throw new Error(`cannot download the style ${address}: ${answer.status}`);
  return answer.text();
}
