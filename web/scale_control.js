import { element } from "./element.js";


/** A bar that says how long it is on the earth, in the middle of the map. */
export class ScaleControl {
  #map;
  #bar;
  #options;
  #update = () => this.#show();

  constructor(options = {}) {
    this.#options = { maxWidth: 100, unit: "metric", ...options };
    this.setUnit(this.#options.unit);
  }

  getDefaultPosition() { return "bottom-left"; }

  onAdd(map) {
    this.#map = map;
    this.#bar = element("div", "mapboxgl-ctrl mapboxgl-ctrl-scale");
    for (const type of ["move", "resize"]) map.on(type, this.#update);
    this.#show();
    return this.#bar;
  }

  onRemove(map) {
    for (const type of ["move", "resize"]) map.off(type, this.#update);
    this.#bar.remove();
    this.#map = undefined;
  }

  setUnit(unit) {
    if (!["metric", "imperial", "nautical"].includes(unit)) throw new Error(`a scale has no unit "${unit}"`);
    this.#options.unit = unit;
    if (this.#map) this.#show();
  }

  #show() {
    const { maxWidth, unit } = this.#options;
    const { clientWidth, clientHeight } = this.#map.getContainer();
    const [x, y] = [clientWidth / 2, clientHeight / 2];
    // The scale changes from north to south, but not from west to east. A short piece is nearly straight.
    const part = maxWidth / 100;
    const meters = 100 * this.#map.unproject([x, y]).distanceTo(this.#map.unproject([x + part, y]));
    const [width, name, nice] = this.#map._scaleBar(meters, maxWidth, unit);
    this.#bar.style.width = `${width}px`;
    this.#bar.textContent = `${nice} ${this.#map._getUIString(`ScaleControl.${name}`)}`;
  }

}
