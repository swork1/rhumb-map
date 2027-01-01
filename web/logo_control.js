import { element } from "./element.js";

/** A logo control: this library shows no logo, so it is empty and hidden. */
export class LogoControl {
  #box;
  getDefaultPosition() { return "bottom-left"; }
  onAdd() {
    this.#box = element("div", "mapboxgl-ctrl");
    this.#box.hidden = true;
    return this.#box;
  }
  onRemove() { this.#box?.remove(); }
}
