// Puts controls in the corners of a map. A control is an object with `onAdd(map)`, which returns its element, and `onRemove(map)`.

import { element } from "./element.js";

const CORNERS = ["top-left", "top-right", "bottom-left", "bottom-right"];

export class Controls {
  #map;
  #home;
  #corners = {};
  #all = [];

  constructor(map, container) {
    this.#map = map;
    this.#home = element("div", "mapboxgl-control-container", container);
    for (const corner of CORNERS) this.#corners[corner] = element("div", `mapboxgl-ctrl-${corner}`, this.#home);
  }

  add(control, corner = control?.getDefaultPosition?.() ?? "top-right") {
    if (typeof control?.onAdd !== "function" || typeof control.onRemove !== "function") throw new Error("a control must have onAdd and onRemove");
    if (!CORNERS.includes(corner)) throw new Error(`a map has no corner "${corner}"`);
    const made = control.onAdd(this.#map);
    this.#all.push(control);
    // The first one is always nearest to the corner.
    if (corner.startsWith("bottom")) this.#corners[corner].prepend(made); else this.#corners[corner].append(made);
  }

  has(control) { return this.#all.includes(control); }

  remove(control) {
    if (!this.has(control)) return;
    this.#all = this.#all.filter((one) => one !== control);
    control.onRemove(this.#map);
  }

  stop() {
    for (const control of [...this.#all]) this.remove(control);
    this.#home.remove();
  }
}
