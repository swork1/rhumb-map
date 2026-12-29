import { element } from "./element.js";

// Each unit by its name in `words.js` and its length in meters, the longest first.
const UNITS = {
  metric: [["Kilometers", 1000], ["Meters", 1]],
  imperial: [["Miles", 1609.344], ["Feet", 0.3048]],
  nautical: [["NauticalMiles", 1852]],
};

/** A bar that says how long it is on the earth, in the middle of the map. */
export class ScaleControl {
  #map;
  #bar;
  #options;
  #update = () => this.#show();

  constructor(options = {}) {
    this.#options = { maxWidth: 100, unit: "metric", ...options };
    if (!Object.hasOwn(UNITS, this.#options.unit)) throw new Error(`a scale has no unit "${this.#options.unit}"`);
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
    if (!Object.hasOwn(UNITS, unit)) throw new Error(`a scale has no unit "${unit}"`);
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
    const units = UNITS[unit];
    const [name, length] = units.find(([, length]) => meters >= length) ?? units.at(-1);
    const most = meters / length;
    const nice = round(most);
    this.#bar.style.width = `${Math.round(maxWidth * nice / most)}px`;
    this.#bar.textContent = `${nice} ${this.#map._getUIString(`ScaleControl.${name}`)}`;
  }
}

/** The largest of 1, 2, 3 and 5 that fits, with any number of zeros. */
function round(most) {
  const zeros = 10 ** Math.floor(Math.log10(most));
  // 0.1 * 3 is a little more than 0.3.
  return Number(((most / zeros >= 5 ? 5 : most / zeros >= 3 ? 3 : most / zeros >= 2 ? 2 : 1) * zeros).toPrecision(1));
}
