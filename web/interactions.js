// Interactions on the map or on target layers. The newest one hears an event first, and returning anything other than `false` stops it.

import { about, ENTERS, LEAVES } from "./layer_listeners.js";

const isHover = (type) => ENTERS.includes(type) || LEAVES.includes(type);
const eventChannel = (type) => (isHover(type) ? "mousemove" : type);

/** Whether two features stand for the same thing. */
function sameFeature(first, second) {
  if (!first || !second) return first === second;
  if (first.id != null && second.id != null) {
    return first.source === second.source && first.sourceLayer === second.sourceLayer && first.id === second.id;
  }
  if (first.id != null || second.id != null) return false;
  return first.layer?.id === second.layer?.id
    && JSON.stringify(first.properties) === JSON.stringify(second.properties)
    && JSON.stringify(first.geometry) === JSON.stringify(second.geometry);
}

export class Interactions {
  #map;
  #ask;
  #all = []; // in the order added
  #listeners = new Map();

  constructor(map, ask) {
    this.#map = map;
    this.#ask = ask;
  }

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
    if (index < 0) return;
    this.#all.splice(index, 1);
    this.#sync();
  }

  stop() {
    this.#all = [];
    this.#sync();
  }

  #sync() {
    const needed = new Set(this.#all.map((entry) => entry.channel));
    if (needed.has("mousemove")) needed.add("mouseout");
    for (const [type, listener] of this.#listeners) {
      if (!needed.has(type)) { this.#map.off(type, listener); this.#listeners.delete(type); }
    }
    for (const type of needed) {
      if (this.#listeners.has(type)) continue;
      const listener = (event) => this.#dispatch(type, event);
      this.#listeners.set(type, listener);
      this.#map.on(type, listener);
    }
  }

  #listenersFor(channel) {
    const matches = this.#all.filter((entry) => entry.channel === channel || (channel === "mouseout" && isHover(entry.type)));
    return matches.reverse();
  }

  #dispatch(channel, event) {
    const active = this.#listenersFor(channel);
    let queried;
    const lookup = () => {
      if (!queried) queried = this.#queryFor(channel, active, event.point);
      return queried;
    };
    if (channel === "mousemove" || channel === "mouseout") this.#dispatchLeaves(active, event, lookup);
    if (channel === "mouseout") {
      for (const entry of active) if (ENTERS.includes(entry.type)) entry.hovered = null;
    }
    if (channel === "mousemove") this.#dispatchEnters(active, event, lookup);
    if (channel !== "mouseout") this.#dispatchPlain(channel, active, event, lookup);
  }

  #queryFor(channel, active, point) {
    if (channel === "mouseout") return { features: [], matches: null, filters: [] };
    const layerIds = [...new Set(active.flatMap((entry) => entry.layerIds ?? []))];
    const layers = layerIds.filter((id) => this.#map.getLayer(id));
    if (layers.length === 0) return { features: [], matches: null, filters: [] };
    const filters = [...new Set(active.filter((entry) => entry.layerIds && entry.filter !== undefined).map((entry) => entry.filter))];
    if (filters.length === 0) return { features: this.#map.queryRenderedFeatures(point, { layers }), matches: null, filters };
    const answer = this.#ask(point, layers, filters);
    return { features: answer?.features ?? [], matches: answer?.matches ?? [], filters };
  }

  #matchingOf(entry, lookup) {
    if (!entry.layerIds) return [];
    const { features, matches, filters } = lookup();
    const filterIndex = entry.filter === undefined ? -1 : filters.indexOf(entry.filter);
    return features.filter((feature, index) => {
      return entry.layerIds.includes(feature.layer?.id) && (filterIndex < 0 || matches[index]?.includes(filterIndex));
    });
  }

  #dispatchLeaves(active, event, lookup) {
    const stopped = new Set();
    for (const entry of active) {
      if (!LEAVES.includes(entry.type) || !this.#all.includes(entry)) continue;
      const previous = entry.hovered;
      const current = entry.layerIds ? (this.#matchingOf(entry, lookup)[0] ?? null) : null;
      if (sameFeature(previous, current)) continue;
      entry.hovered = current;
      if (previous && !stopped.has(entry.type) && this.#invoke(entry, event, previous) !== false) stopped.add(entry.type);
    }
  }

  #dispatchEnters(active, event, lookup) {
    const stopped = new Set();
    for (const entry of active) {
      if (!ENTERS.includes(entry.type) || !entry.layerIds || !this.#all.includes(entry)) continue;
      const previous = entry.hovered;
      const matches = this.#matchingOf(entry, lookup);
      const top = matches[0] ?? null;
      if (sameFeature(previous, top)) continue;
      if (!top) { entry.hovered = null; continue; }
      if (stopped.has(entry.type)) { entry.hovered = top; continue; }
      entry.hovered = this.#firstAccepted(entry, event, matches, stopped);
    }
  }

  #firstAccepted(entry, event, matches, stopped) {
    for (const feature of matches) {
      if (this.#invoke(entry, event, feature) !== false) {
        stopped.add(entry.type);
        return feature;
      }
    }
    return null;
  }

  #dispatchPlain(type, active, event, lookup) {
    let stopped = false;
    for (const entry of active) {
      if (stopped || entry.type !== type || !this.#all.includes(entry)) continue;
      if (!entry.layerIds) {
        if (this.#invoke(entry, event, undefined) !== false) stopped = true;
        continue;
      }
      for (const feature of this.#matchingOf(entry, lookup)) {
        if (this.#invoke(entry, event, feature) !== false) { stopped = true; break; }
      }
    }
  }

  #invoke(entry, event, feature) {
    const interaction = {
      id: entry.id,
      type: entry.type,
      ...(entry.target && { target: entry.target }),
      ...(entry.filter !== undefined && { filter: entry.filter }),
    };
    const more = { interaction, ...(feature !== undefined && { feature }) };
    return entry.handler.call(this.#map, about(event, entry.type, undefined, more));
  }
}
