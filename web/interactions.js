// Interactions on the map or on target layers. The newest hears an event first, and returning anything other than `false` stops it.
import { about, ENTERS, LEAVES } from "./layer_listeners.js";

const isHover = (type) => ENTERS.includes(type) || LEAVES.includes(type);
const eventChannel = (type) => (isHover(type) ? "mousemove" : type);
const featureKey = (f) => JSON.stringify(f.id != null ? [f.source, f.sourceLayer, f.id] : [f.layer?.id, f.properties, f.geometry]);
const sameFeature = (a, b) => Boolean(a) === Boolean(b) && (!a || featureKey(a) === featureKey(b));

export class Interactions {
  #map;
  #all = []; // in the order added
  #listeners = new Map();

  constructor(map) { this.#map = map; }

  add(id, { type, target, filter, handler }) {
    if (this.#all.some((entry) => entry.id === id)) throw new Error(`there is already an interaction "${id}"`);
    if (typeof handler !== "function") throw new Error(`a handler for "${id}" must be a function`);
    const layerIds = target?.layerId === undefined ? null : [target.layerId].flat();
    this.#all.push({ id, type, target, layerIds, filter, handler, hovered: null, channel: eventChannel(type) });
    this.#sync();
    return Boolean(layerIds);
  }

  remove(id) {
    const index = this.#all.findIndex((entry) => entry.id === id);
    if (index >= 0) { this.#all.splice(index, 1); this.#sync(); }
  }

  stop() { this.#all = []; this.#sync(); }

  #sync() {
    const needed = new Set(this.#all.map((entry) => entry.channel));
    if (needed.has("mousemove")) needed.add("mouseout");
    for (const [type, listener] of this.#listeners) if (!needed.has(type)) { this.#map.off(type, listener); this.#listeners.delete(type); }
    for (const type of needed) {
      if (this.#listeners.has(type)) continue;
      const listener = (event) => this.#dispatch(type, event);
      this.#listeners.set(type, listener);
      this.#map.on(type, listener);
    }
  }

  #dispatch(channel, event) {
    const active = this.#all.filter((entry) => entry.channel === channel || (channel === "mouseout" && isHover(entry.type))).reverse();
    const cache = new Map();
    const lookup = (entry) => this.#featuresFor(entry, channel, event.point, cache);
    if (channel === "mousemove" || channel === "mouseout") this.#dispatchLeaves(active, event, lookup);
    if (channel === "mouseout") { for (const entry of active) if (ENTERS.includes(entry.type)) entry.hovered = null; return; }
    if (channel === "mousemove") this.#dispatchEnters(active, event, lookup);
    this.#dispatchPlain(channel, active, event, lookup);
  }

  #featuresFor(entry, channel, point, cache) {
    if (!entry.layerIds || channel === "mouseout") return [];
    const layers = entry.layerIds.filter((id) => this.#map.getLayer(id)).sort();
    if (layers.length === 0) return [];
    const key = JSON.stringify([layers, entry.filter]);
    if (!cache.has(key)) {
      cache.set(key, this.#map.queryRenderedFeatures(point, entry.filter === undefined ? { layers } : { layers, filter: entry.filter }));
    }
    return cache.get(key);
  }

  #each(active, keep, run) {
    const stopped = new Set();
    for (const entry of active) if (keep(entry) && this.#all.includes(entry)) run(entry, stopped);
  }

  #dispatchLeaves(active, event, lookup) {
    this.#each(active, (entry) => LEAVES.includes(entry.type), (entry, stopped) => {
      const previous = entry.hovered;
      const current = lookup(entry)[0] ?? null;
      if (sameFeature(previous, current)) return;
      entry.hovered = current;
      if (previous && !stopped.has(entry.type) && this.#invoke(entry, event, previous) !== false) stopped.add(entry.type);
    });
  }

  #dispatchEnters(active, event, lookup) {
    this.#each(active, (entry) => ENTERS.includes(entry.type) && entry.layerIds, (entry, stopped) => {
      const matches = lookup(entry);
      const top = matches[0] ?? null;
      if (sameFeature(entry.hovered, top)) return;
      entry.hovered = top;
      if (top && !stopped.has(entry.type)) this.#tryFeatures(entry, event, matches, stopped);
    });
  }

  #dispatchPlain(type, active, event, lookup) {
    this.#each(active, (entry) => entry.type === type, (entry, stopped) => {
      if (stopped.has(type)) return;
      if (entry.layerIds) this.#tryFeatures(entry, event, lookup(entry), stopped);
      else if (this.#invoke(entry, event, undefined) !== false) stopped.add(type);
    });
  }

  #tryFeatures(entry, event, matches, stopped) {
    for (const feature of matches) {
      if (this.#invoke(entry, event, feature) !== false) { stopped.add(entry.type); return; }
    }
  }

  #invoke(entry, event, feature) {
    const interaction = {
      id: entry.id, type: entry.type,
      ...(entry.target && { target: entry.target }),
      ...(entry.filter !== undefined && { filter: entry.filter }),
    };
    return entry.handler.call(this.#map, about(event, entry.type, undefined, { interaction, ...(feature !== undefined && { feature }) }));
  }
}
