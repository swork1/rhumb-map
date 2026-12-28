import { controlButton } from "./control_button.js";
import { element } from "./element.js";

const NEAR = 1e-6; // a zoom is made of many small steps, so it can end a tiny bit beside the limit

/** Two buttons that zoom, and a compass that puts north on top again. */
export class NavigationControl {
  #map;
  #box;
  #listeners = {};
  #options;

  constructor(options = {}) {
    this.#options = { showZoom: true, showCompass: true, ...options };
  }

  onAdd(map) {
    this.#map = map;
    this.#box = element("div", "mapboxgl-ctrl mapboxgl-ctrl-group");
    if (this.#options.showZoom) {
      const closer = controlButton(this.#box, "mapboxgl-ctrl-zoom-in", "Zoom in", () => map.zoomIn());
      const wider = controlButton(this.#box, "mapboxgl-ctrl-zoom-out", "Zoom out", () => map.zoomOut());
      this.#listen("zoom", () => {
        const zoom = map.getZoom();
        closer.disabled = zoom > map.getMaxZoom() - NEAR;
        wider.disabled = zoom < map.getMinZoom() + NEAR;
      });
    }
    if (this.#options.showCompass) {
      const compass = controlButton(this.#box, "mapboxgl-ctrl-compass", "Put north on top", () => map.resetNorth());
      this.#listen("rotate", () => { compass.firstChild.style.transform = `rotate(${-map.getBearing()}deg)`; });
    }
    this.#box.hidden = !this.#options.showZoom && !this.#options.showCompass;
    return this.#box;
  }

  /** Shows how it is now, and again after every event of this type. */
  #listen(type, show) {
    this.#listeners[type] = show;
    this.#map.on(type, show);
    show();
  }

  onRemove() {
    for (const [type, show] of Object.entries(this.#listeners)) this.#map.off(type, show);
    this.#box.remove();
  }
}
