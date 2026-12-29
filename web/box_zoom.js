// Zooms to a box that the mouse draws while Shift is held down.

import { Switch } from "./switch.js";

export class BoxZoom extends Switch {
  #map;
  #holder;
  #tolerance;
  #drawing; // stops the listeners of the box that is drawn now

  /** A press that moves less than `tolerance` pixels draws no box. `signal` stops it when the map goes. */
  constructor(on, map, holder, tolerance, signal) {
    super(on);
    [this.#map, this.#holder, this.#tolerance] = [map, holder, tolerance];
    signal.addEventListener("abort", () => this.#drawing?.abort());
  }

  isActive() { return this.#drawing !== undefined; }

  /** Takes a press of the mouse if it begins a box. */
  begin(event) {
    if (!this.isEnabled() || !event.shiftKey || event.button !== 0 || event.pointerType !== "mouse") return false;
    this.#drawing?.abort();
    const { signal } = this.#drawing = new AbortController();
    const place = ({ clientX, clientY }) => {
      const { left, top } = this.#holder.getBoundingClientRect();
      return [clientX - left, clientY - top];
    };
    const from = place(event);
    const container = this.#map.getContainer();
    let box;
    const tell = (type, originalEvent) => this.#map.fire(type, { originalEvent });
    const end = (originalEvent, done) => {
      this.#drawing.abort();
      if (box) tell(done ? "boxzoomend" : "boxzoomcancel", originalEvent);
      if (box && done) this.#map.fitScreenCoordinates(from, place(originalEvent), this.#map.getBearing(), { linear: true }, { originalEvent });
    };
    signal.addEventListener("abort", () => {
      this.#drawing = undefined;
      box?.remove();
      container.classList.remove("mapboxgl-crosshair");
    });
    const listen = (type, hear) => window.addEventListener(type, hear, { signal });
    listen("pointermove", (moved) => {
      const to = place(moved);
      if (!box) {
        if (Math.hypot(to[0] - from[0], to[1] - from[1]) < this.#tolerance) return;
        box = container.appendChild(document.createElement("div"));
        box.className = "mapboxgl-boxzoom";
        container.classList.add("mapboxgl-crosshair");
        tell("boxzoomstart", moved);
      }
      const [x, y] = from.map((n, i) => Math.min(n, to[i]));
      Object.assign(box.style, { transform: `translate(${x}px, ${y}px)`, width: `${Math.abs(to[0] - from[0])}px`, height: `${Math.abs(to[1] - from[1])}px` });
    });
    listen("pointerup", (up) => end(up, true));
    listen("pointercancel", (lost) => end(lost, false));
    listen("keydown", (key) => { if (key.key === "Escape") end(key, false); });
    return true;
  }
}
