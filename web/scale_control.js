import { element } from "./element.js";
import { pageMath } from "./engine.js";

const UNITS = ["metric", "imperial", "nautical"];
const NAMES = ["Kilometers", "Meters", "Miles", "Feet", "NauticalMiles"];

/** A bar that says how long it is on the earth, in the middle of the map. */
export class ScaleControl {
  #map;
  #bar;
  #options;
  #update = () => this.#show();

  constructor(options = {}) {
    this.#options = { maxWidth: 100, unit: "metric", ...options };
    if (!UNITS.includes(this.#options.unit)) throw new Error(`a scale has no unit "${this.#options.unit}"`);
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
    if (!UNITS.includes(unit)) throw new Error(`a scale has no unit "${unit}"`);
    this.#options.unit = unit;
    if (this.#map) this.#show();
  }

  #show() {
    const { maxWidth, unit } = this.#options;
    const { clientWidth, clientHeight } = this.#map.getContainer();
    const [x, y] = [clientWidth / 2, clientHeight / 2];
    const [a, b] = [this.#map.unproject([x, y]), this.#map.unproject([x + maxWidth / 100, y])];
    const [width, nice, name] = pageMath(0, [a.lng, a.lat, b.lng, b.lat, maxWidth, UNITS.indexOf(unit)], 3);
    this.#bar.style.width = `${width}px`;
    this.#bar.textContent = `${Number(nice.toPrecision(1))} ${this.#map._getUIString(`ScaleControl.${NAMES[name]}`)}`;
  }
}
