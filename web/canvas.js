// The canvas of a map, and drawing on it with WebGL.

import { Drawing } from "./drawing.js";

const MOST = 8192; // pixels on a side. Browsers draw larger canvases with fewer pixels, without a word.

export class Canvas {
  #gl;
  #drawing;
  #fixedRatio;
  #ratio = 1; // how many pixels of the canvas there are for one of the page
  element = document.createElement("canvas");

  constructor(holder, { antialias, preserveDrawingBuffer, pixelRatio }) {
    this.#fixedRatio = pixelRatio;
    this.element.className = "mapboxgl-canvas";
    this.element.tabIndex = 0;
    this.element.setAttribute("aria-label", "Map");
    this.element.setAttribute("role", "region");
    this.element.style.cssText = "position: absolute; left: 0; top: 0";
    holder.append(this.element);
    this.#gl = this.element.getContext("webgl2", { antialias, preserveDrawingBuffer, depth: false, stencil: true });
    if (!this.#gl) {
      this.element.remove();
      throw new Error("this browser cannot draw maps: it has no WebGL 2");
    }
    this.restore();
  }

  /** Starts over with drawing, without any shapes. */
  restore() {
    this.#drawing = new Drawing(this.#gl);
  }

  /** Width and height are in pixels of the page. The canvas itself has as many as the screen can show. */
  resize(width, height) {
    const most = Math.min(MOST, this.#gl.getParameter(this.#gl.MAX_RENDERBUFFER_SIZE) || MOST);
    const ratio = this.#ratio = Math.min(this.#fixedRatio ?? (window.devicePixelRatio || 1), most / Math.max(width, height, 1));
    this.element.width = Math.floor(width * ratio);
    this.element.height = Math.floor(height * ratio);
    this.element.style.width = `${width}px`;
    this.element.style.height = `${height}px`;
  }

  get ratio() { return this.#ratio; }
  addShape(number, each, points) { this.#drawing.add(number, each, points); }
  openShape(number, each, length) { this.#drawing.open(number, each, length); }
  fillShape(number, from, points) { this.#drawing.fill(number, from, points); }
  dropShape(number) { this.#drawing.drop(number); }
  addRaster(number, bitmap) { if (!this.#gl.isContextLost()) this.#drawing.addRaster(number, bitmap); }
  dropRaster(number) { this.#drawing.dropRaster(number); }
  forgetShapes() { this.#drawing.forget(); }
  draw(steps, pictures) { if (!this.#gl.isContextLost()) this.#drawing.follow(steps, this.#ratio, pictures); }

  remove() {
    this.element.remove();
    this.#gl.getExtension("WEBGL_lose_context")?.loseContext();
  }
}
