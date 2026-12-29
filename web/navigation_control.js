import { controlButton } from "./control_button.js";
import { element } from "./element.js";

const NEAR = 1e-6; // a zoom is made of many small steps, so it can end a tiny bit beside the limit

/** Two buttons that zoom, and a compass that puts north on top again. With `visualizePitch` it tilts with the map, and lays it flat too. */
export class NavigationControl {
  #map;
  #box;
  #listeners = {};
  #options;

  constructor(options = {}) {
    this.#options = { showZoom: true, showCompass: true, visualizePitch: false, ...options };
  }

  onAdd(map) {
    this.#map = map;
    this.#box = element("div", "mapboxgl-ctrl mapboxgl-ctrl-group");
    if (this.#options.showZoom) {
      const closer = controlButton(this.#box, "mapboxgl-ctrl-zoom-in", map._getUIString("NavigationControl.ZoomIn"), () => map.zoomIn());
      const wider = controlButton(this.#box, "mapboxgl-ctrl-zoom-out", map._getUIString("NavigationControl.ZoomOut"), () => map.zoomOut());
      this.#listen("zoom", () => {
        const zoom = map.getZoom();
        closer.disabled = zoom > map.getMaxZoom() - NEAR;
        wider.disabled = zoom < map.getMinZoom() + NEAR;
      });
    }
    if (this.#options.showCompass) {
      const tilts = this.#options.visualizePitch;
      const compass = controlButton(this.#box, "mapboxgl-ctrl-compass", map._getUIString("NavigationControl.ResetBearing"), () => { if (tilts) map.resetNorthPitch(); else map.resetNorth(); });
      const show = () => { compass.firstChild.style.transform = `${tilts ? `rotateX(${map.getPitch()}deg) ` : ""}rotate(${-map.getBearing()}deg)`; };
      this.#listen("rotate", show);
      if (tilts) this.#listen("pitch", show);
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
