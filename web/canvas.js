// The canvas of a map, and drawing on it with WebGL.

import { Drawing } from "./drawing.js";

export class Canvas {
  #gl;
  #drawing;
  #ratio;
  element = document.createElement("canvas");

  constructor(holder, { antialias, preserveDrawingBuffer, pixelRatio }) {
    this.#ratio = pixelRatio;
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
    const ratio = this.#ratio ?? (window.devicePixelRatio || 1);
    this.element.width = Math.floor(width * ratio);
    this.element.height = Math.floor(height * ratio);
    this.element.style.width = `${width}px`;
    this.element.style.height = `${height}px`;
  }

  addShape(number, points) { this.#drawing.add(number, points); }
  forgetShapes() { this.#drawing.forget(); }
  draw(steps) { if (!this.#gl.isContextLost()) this.#drawing.follow(steps); }

  remove() {
    this.element.remove();
    this.#gl.getExtension("WEBGL_lose_context")?.loseContext();
  }
}
