import { controlButton } from "./control_button.js";
import { element } from "./element.js";
import { listen } from "./events.js";

const NEAR = 1e-6; // a zoom is made of many small steps, so it can end a tiny bit beside the limit

/** Two buttons that zoom, and a compass that puts north on top again. With `visualizePitch` it tilts with the map, and lays it flat too. */
export class NavigationControl {
  #map;
  #box;
  #unlisten;
  #options;

  constructor(options = {}) {
    this.#options = { showZoom: true, showCompass: true, visualizePitch: false, visualizeRoll: true, ...options };
  }

  onAdd(map) {
    this.#map = map;
    this.#box = element("div", "mapboxgl-ctrl mapboxgl-ctrl-group");
    const pairs = [];
    if (this.#options.showZoom) {
      const closer = controlButton(this.#box, "mapboxgl-ctrl-zoom-in", map._getUIString("NavigationControl.ZoomIn"), () => map.zoomIn());
      const wider = controlButton(this.#box, "mapboxgl-ctrl-zoom-out", map._getUIString("NavigationControl.ZoomOut"), () => map.zoomOut());
      pairs.push(["zoom", () => {
        const zoom = map.getZoom();
        closer.disabled = zoom > map.getMaxZoom() - NEAR;
        wider.disabled = zoom < map.getMinZoom() + NEAR;
      }]);
    }
    if (this.#options.showCompass) {
      const [tilts, rolls] = [this.#options.visualizePitch, this.#options.visualizeRoll];
      const compass = controlButton(this.#box, "mapboxgl-ctrl-compass", map._getUIString("NavigationControl.ResetBearing"), () => { if (tilts) map.resetNorthPitch(); else map.resetNorth(); });
      const show = () => {
        const roll = rolls ? map.getRoll() : 0;
        const tilt = tilts ? `rotateX(${map.getPitch()}deg) ` : "";
        compass.firstChild.style.transform = tilts && roll
          ? `rotate(${-roll}deg) ${tilt}rotate(${-map.getBearing()}deg)`
          : `${tilt}rotate(${-map.getBearing() - roll}deg)`;
      };
      pairs.push(["rotate", show], ...(tilts ? [["pitch", show]] : []), ...(rolls ? [["roll", show]] : []));
    }
    // Shows how it is now, and again after every event of this type.
    for (const [, show] of pairs) show();
    this.#unlisten = listen(map, pairs);
    this.#box.hidden = !this.#options.showZoom && !this.#options.showCompass;
    return this.#box;
  }

  onRemove() {
    this.#unlisten();
    this.#box.remove();
  }
}
