// Interactions on the map or on target layers. The newest one hears an event first, and returning anything other than `false` stops older ones.

import { about, ENTERS, LEAVES } from "./layer_listeners.js";

const isHover = (type) => ENTERS.includes(type) || LEAVES.includes(type);
const channel = (type) => (isHover(type) ? "mousemove" : type);

export class Interactions {
  #map;
  #ask;
  #all = []; // in the order added
  #on = new Map();

  constructor(map, ask) { this.#map = map; this.#ask = ask; }

  add(id, { type, target, filter, handler }) {
    if (this.#all.some((one) => one.id === id)) throw new Error(`there is already an interaction "${id}"`);
    if (typeof handler !== "function") throw new Error(`a handler for "${id}" must be a function`);
    const ids = target?.layerId === undefined ? null : [target.layerId].flat();
    this.#all.push({ id, type, target, ids, filter, handler, inside: false, ch: channel(type) });
    this.#sync();
    return Boolean(ids);
  }

  remove(id) {
    const at = this.#all.findIndex((one) => one.id === id);
    if (at < 0) return;
    this.#all.splice(at, 1);
    this.#sync();
  }

  stop() { this.#all = []; this.#sync(); }

  #sync() {
    const need = new Set(this.#all.map((one) => one.ch));
    if (need.has("mousemove")) need.add("mouseout");
    for (const [type, fn] of this.#on) if (!need.has(type)) { this.#map.off(type, fn); this.#on.delete(type); }
    for (const type of need) if (!this.#on.has(type)) {
      const fn = (event) => this.#dispatch(type, event);
      this.#on.set(type, fn);
      this.#map.on(type, fn);
    }
  }

  #dispatch(type, event) {
    const list = this.#all.filter((one) => one.ch === type || (type === "mouseout" && LEAVES.includes(one.type))).reverse();
    let hit;
    const find = () => (hit ??= (() => {
      if (type === "mouseout") return { features: [], matches: null };
      const layers = [...new Set(list.flatMap((one) => one.ids ?? []))].filter((id) => this.#map.getLayer(id));
      if (layers.length === 0) return { features: [], matches: null };
      const filters = [...new Set(list.filter((one) => one.ids && one.filter !== undefined).map((one) => one.filter))];
      if (filters.length === 0) return { features: this.#map.queryRenderedFeatures(event.point, { layers }), matches: null };
      const got = this.#ask(event.point, layers, filters);
      return { features: got?.features ?? [], matches: got?.matches ?? [], filters };
    })());
    const stopped = new Set();
    for (const one of list) {
      if (!this.#all.includes(one)) continue;
      let feature;
      if (one.ids) {
        const { features, matches, filters } = find();
        const fi = one.filter === undefined ? -1 : filters.indexOf(one.filter);
        feature = features.find((f, i) => one.ids.includes(f.layer?.id) && (fi < 0 || matches[i]?.includes(fi)));
      }
      const enter = ENTERS.includes(one.type);
      const go = isHover(one.type) ? ((was) => ((one.inside = Boolean(feature)), enter ? one.inside && !was : was && !one.inside))(one.inside) : !one.ids || Boolean(feature);
      if (!go || stopped.has(one.type)) continue;
      const interaction = { id: one.id, type: one.type, ...(one.target && { target: one.target }), ...(one.filter !== undefined && { filter: one.filter }) };
      const more = { interaction, ...(one.ids && (!isHover(one.type) || enter) && { feature }) };
      if (one.handler.call(this.#map, about(event, one.type, undefined, more)) !== false) stopped.add(one.type);
    }
  }
}
