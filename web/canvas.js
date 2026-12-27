// The canvas of a map, and drawing on it with WebGL.

export class Canvas {
  #gl;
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
    this.#gl = this.element.getContext("webgl2", { antialias, preserveDrawingBuffer });
    if (!this.#gl) {
      this.element.remove();
      throw new Error("this browser cannot draw maps: it has no WebGL 2");
    }
  }

  /** Width and height are in pixels of the page. The canvas itself has as many as the screen can show. */
  resize(width, height) {
    const ratio = this.#ratio ?? (window.devicePixelRatio || 1);
    this.element.width = Math.floor(width * ratio);
    this.element.height = Math.floor(height * ratio);
    this.element.style.width = `${width}px`;
    this.element.style.height = `${height}px`;
  }

  draw(background) {
    const gl = this.#gl;
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.clearColor(...background);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }

  remove() {
    this.element.remove();
    this.#gl.getExtension("WEBGL_lose_context")?.loseContext();
  }
}
