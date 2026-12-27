import { controlButton } from "./control_button.js";
import { element } from "./element.js";

const NEAR = 1e-6; // a zoom is made of many small steps, so it can end a tiny bit beside the limit

/** Two buttons that zoom. There is no compass, because the map cannot turn yet. */
export class NavigationControl {
  #map;
  #box;
  #update;
  #options;

  constructor(options = {}) {
    this.#options = { showZoom: true, ...options };
  }

  onAdd(map) {
    this.#map = map;
    this.#box = element("div", "mapboxgl-ctrl mapboxgl-ctrl-group");
    if (this.#options.showZoom) {
      const closer = controlButton(this.#box, "mapboxgl-ctrl-zoom-in", "Zoom in", () => map.zoomIn());
      const wider = controlButton(this.#box, "mapboxgl-ctrl-zoom-out", "Zoom out", () => map.zoomOut());
      this.#update = () => {
        const zoom = map.getZoom();
        closer.disabled = zoom > map.getMaxZoom() - NEAR;
        wider.disabled = zoom < map.getMinZoom() + NEAR;
      };
      map.on("zoom", this.#update);
      this.#update();
    }
    this.#box.hidden = !this.#options.showZoom;
    return this.#box;
  }

  onRemove() {
    if (this.#update) this.#map.off("zoom", this.#update);
    this.#box.remove();
  }
}
