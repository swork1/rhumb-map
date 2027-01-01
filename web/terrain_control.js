import { controlButton } from "./control_button.js";
import { element } from "./element.js";
import { listen } from "./events.js";

/** A button that turns 3D ground on and off, from `{ source, exaggeration }`. */
export class TerrainControl {
  #map;
  #box;
  #button;
  #options;
  #unlisten;

  constructor(options = {}) {
    if (typeof options?.source !== "string" || !options.source) throw new Error("a terrain control needs the id of a source of heights");
    this.#options = options;
  }

  onAdd(map) {
    this.#map = map;
    this.#box = element("div", "mapboxgl-ctrl mapboxgl-ctrl-group");
    this.#button = controlButton(this.#box, "mapboxgl-ctrl-terrain", "", () => map.setTerrain(map.getTerrain() ? null : this.#options));
    this.#unlisten = listen(map, { terrain: () => this.#show(), "style.load": () => this.#show() });
    this.#show();
    return this.#box;
  }

  onRemove() {
    this.#unlisten();
    this.#box.remove();
    this.#map = undefined;
  }

  #show() {
    const on = Boolean(this.#map.getTerrain());
    const says = this.#map._getUIString(on ? "TerrainControl.Disable" : "TerrainControl.Enable");
    this.#button.classList.toggle("mapboxgl-ctrl-terrain-enabled", on);
    Object.assign(this.#button, { ariaLabel: says, title: says });
  }
}
