// Lets a page listen to the mouse and fingers on some layers only. The events then have the `features` that were met.

export const ENTERS = ["mouseenter", "mouseover"];
export const LEAVES = ["mouseleave", "mouseout"];

export class LayerListeners {
  #map;
  #all = [];

  constructor(map) {
    this.#map = map;
  }

  /** `layers` is the id of a layer, or a list of them. */
  on(type, layers, listener, once = false) {
    if (typeof listener !== "function") throw new Error(`a listener for "${type}" must be a function`);
    const ids = [layers].flat();
    const entry = { type, key: keyOf(ids), listener, parts: this.#parts(type, ids, (event, features) => {
      if (once) this.#drop(entry);
      listener.call(this.#map, about(event, type, features));
    }) };
    this.#all.push(entry);
    for (const [name, part] of entry.parts) this.#map.on(name, part);
  }

  off(type, layers, listener) {
    const key = keyOf([layers].flat());
    for (const entry of this.#all.filter((one) => one.type === type && one.key === key && one.listener === listener)) this.#drop(entry);
  }

  stop() { this.#all.forEach((entry) => this.#drop(entry)); }

  #drop(entry) {
    this.#all = this.#all.filter((one) => one !== entry);
    for (const [name, part] of entry.parts) this.#map.off(name, part);
  }

  /** What to listen to on the whole map, to know when to call `tell`. */
  #parts(type, ids, tell) {
    const find = ({ point }) => {
      // A layer may not be there yet, or no longer.
      const layers = ids.filter((id) => this.#map.getLayer(id));
      return layers.length > 0 ? this.#map.queryRenderedFeatures(point, { layers }) : [];
    };
    const [enters, leaves] = [ENTERS.includes(type), LEAVES.includes(type)];
    if (!enters && !leaves) return [[type, (event) => {
      const features = find(event);
      if (features.length > 0) tell(event, features);
    }]];
    let inside = false;
    const went = (event, features) => {
      const before = inside;
      inside = features.length > 0;
      if (enters && inside && !before) tell(event, features);
      if (leaves && before && !inside) tell(event);
    };
    return [["mousemove", (event) => went(event, find(event))], ["mouseout", (event) => went(event, [])]];
  }
}

const keyOf = (ids) => JSON.stringify([...ids].sort());

/** The event as one of these layers tells it. Stopping it stops the event of the whole map. */
export const about = (event, type, features, more) => ({
  ...event, type, ...(features && { features }), ...more,
  preventDefault: () => event.preventDefault(),
  get defaultPrevented() { return event.defaultPrevented; },
});
