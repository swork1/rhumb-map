// The canvas of a map, and drawing on it with WebGL.

import { Drawing } from "./drawing.js";

const MOST = [8192, 8192]; // pixels on each side. Browsers draw larger canvases with fewer pixels, without a word.

let can;

/** Whether this browser can draw maps. */
export function supported() {
  if (can === undefined) {
    const gl = document.createElement("canvas").getContext("webgl2");
    can = Boolean(gl);
    gl?.getExtension("WEBGL_lose_context")?.loseContext(); // Browsers have room for only a few of these.
  }
  return can;
}

export class Canvas {
  gl;
  #sizes; // hears when the size changes
  #drawing;
  #fixedRatio;
  #most;
  #ratio = 1; // how many pixels of the canvas there are for one of the page
  element = document.createElement("canvas");

  constructor(holder, { antialias, preserveDrawingBuffer, failIfMajorPerformanceCaveat, pixelRatio, maxCanvasSize = MOST, canvasContextAttributes, title }) {
    if (!Array.isArray(maxCanvasSize) || maxCanvasSize.length !== 2 || !maxCanvasSize.every((n) => typeof n === "number" && Number.isFinite(n) && n > 0)) throw new Error("maxCanvasSize must be an array of two positive numbers");
    this.#most = maxCanvasSize;
    this.#fixedRatio = pixelRatio;
    this.element.className = "mapboxgl-canvas";
    this.element.tabIndex = 0;
    this.element.setAttribute("aria-label", title);
    this.element.setAttribute("role", "region");
    this.element.style.cssText = "position: absolute; left: 0; top: 0";
    holder.append(this.element);
    this.gl = this.element.getContext("webgl2", { antialias, preserveDrawingBuffer, failIfMajorPerformanceCaveat, depth: true, stencil: true, ...canvasContextAttributes });
    if (!this.gl) {
      this.element.remove();
      throw new Error("this browser cannot draw maps: it has no WebGL 2");
    }
    this.restore();
  }

  /** Starts over with drawing, without any shapes. */
  restore() {
    this.#drawing = new Drawing(this.gl, this);
  }

  /** Width and height are in pixels of the page. The canvas itself has as many as the screen can show. */
  resize(width, height) {
    const drawable = this.gl.getParameter(this.gl.MAX_RENDERBUFFER_SIZE) || MOST[0];
    const mostWidth = Math.min(this.#most[0], drawable);
    const mostHeight = Math.min(this.#most[1], drawable);
    const ratio = this.#ratio = Math.min(this.#fixedRatio ?? (window.devicePixelRatio || 1), mostWidth / Math.max(width, 1), mostHeight / Math.max(height, 1));
    this.element.width = Math.floor(width * ratio);
    this.element.height = Math.floor(height * ratio);
    this.element.style.width = `${width}px`;
    this.element.style.height = `${height}px`;
  }

  get ratio() { return this.#ratio; }
  setRatio(ratio) { this.#fixedRatio = ratio > 0 ? ratio : undefined; }
  addShape(shape) { this.#drawing.add(shape); }
  openShape(shape) { this.#drawing.open(shape); }
  fillShape(number, from, part) { this.#drawing.fill(number, from, part); }
  dropShape(number) { this.#drawing.drop(number); }
  addRaster(number, bitmap) { if (!this.gl.isContextLost()) this.#drawing.addRaster(number, bitmap); }
  dropRaster(number) { this.#drawing.dropRaster(number); }
  forgetShapes() { this.#drawing.forget(); }
  draw(calls, pictures) { if (!this.gl.isContextLost()) this.#drawing.follow(calls, pictures); }

  /** Calls `changed` when `container` gets another size than this has. */
  follow(container, changed) {
    this.#sizes = new ResizeObserver(() => {
      const { width, height } = this.element.style;
      if (width !== `${container.clientWidth}px` || height !== `${container.clientHeight}px`) changed();
    });
    this.#sizes.observe(container);
  }

  remove() {
    this.#sizes?.disconnect();
    this.#drawing.forget();
    this.element.remove();
    this.gl.getExtension("WEBGL_lose_context")?.loseContext();
  }
}
