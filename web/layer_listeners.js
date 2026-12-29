// Lets a page listen to the mouse and fingers on some layers, either as layer listeners or as interactions.
// Both share one subscription per map event channel and one per-event feature query cache.
// Layer listeners run in order added with `features`. Interactions run newest first with `feature`, and returning anything other than `false` stops that event type.

const ENTERS = ["mouseenter", "mouseover"];
const LEAVES = ["mouseleave", "mouseout"];
const isHover = (type) => ENTERS.includes(type) || LEAVES.includes(type);
const channelOf = (type) => (isHover(type) ? "mousemove" : type);
const featureKey = (f) => JSON.stringify(f.id != null ? [f.source, f.sourceLayer, f.id] : [f.layer?.id, f.properties, f.geometry]);
const sameFeature = (a, b) => Boolean(a) === Boolean(b) && (!a || featureKey(a) === featureKey(b));

export class LayerListeners {
  #map;
  #all = [];
  #listeners = new Map();

  constructor(map) { this.#map = map; }

  /** `layers` is the id of a layer, or a list of them. */
  on(type, layers, listener, once = false) {
    if (typeof listener !== "function") throw new Error(`a listener for "${type}" must be a function`);
    const layerIds = [layers].flat();
    this.#all.push({ type, key: JSON.stringify([...layerIds].sort()), layerIds, listener, once, channel: channelOf(type), inside: false });
    this.#sync();
  }

  off(type, layers, listener) {
    const key = JSON.stringify([...[layers].flat()].sort());
    this.#all = this.#all.filter((entry) => entry.handler || !(entry.type === type && entry.key === key && entry.listener === listener));
    this.#sync();
  }

  addInteraction(id, { type, target, filter, handler }) {
    if (this.#all.some((entry) => entry.id === id)) throw new Error(`there is already an interaction "${id}"`);
    if (typeof handler !== "function") throw new Error(`a handler for "${id}" must be a function`);
    const layerIds = target?.layerId === undefined ? null : [target.layerId].flat();
    this.#all.push({ id, type, target, layerIds, filter, handler, channel: channelOf(type), hovered: null });
    this.#sync();
    return Boolean(layerIds);
  }

  removeInteraction(id) {
    this.#all = this.#all.filter((entry) => entry.id !== id);
    this.#sync();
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
    const cache = new Map();
    const lookup = (entry) => this.#featuresFor(entry, channel, event.point, cache);
    const active = this.#all.filter((entry) => entry.channel === channel || (channel === "mouseout" && isHover(entry.type)));
    this.#dispatchLayers(active.filter((entry) => !entry.handler), channel, event, lookup);
    this.#dispatchInteractions(active.filter((entry) => entry.handler).reverse(), channel, event, lookup);
  }

  #featuresFor(entry, channel, point, cache) {
    if (!entry.layerIds || channel === "mouseout") return [];
    // A layer may not be there yet, or no longer.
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

  #dispatchLayers(entries, channel, event, lookup) {
    this.#each(entries, () => true, (entry) => {
      const features = lookup(entry);
      const tell = (found) => {
        if (entry.once) { this.#all = this.#all.filter((one) => one !== entry); this.#sync(); }
        entry.listener.call(this.#map, about(event, entry.type, found));
      };
      if (!isHover(entry.type)) { if (features.length > 0) tell(features); return; }
      const before = entry.inside;
      entry.inside = features.length > 0;
      if (ENTERS.includes(entry.type) && entry.inside && !before) tell(features);
      if (LEAVES.includes(entry.type) && before && !entry.inside) tell();
    });
  }

  #dispatchInteractions(entries, channel, event, lookup) {
    if (channel === "mousemove" || channel === "mouseout") {
      this.#each(entries, (entry) => LEAVES.includes(entry.type), (entry, stopped) => {
        const previous = entry.hovered;
        const current = lookup(entry)[0] ?? null;
        if (sameFeature(previous, current)) return;
        entry.hovered = current;
        if (previous && !stopped.has(entry.type) && this.#invoke(entry, event, previous) !== false) stopped.add(entry.type);
      });
    }
    if (channel === "mouseout") { for (const entry of entries) if (ENTERS.includes(entry.type)) entry.hovered = null; return; }
    if (channel === "mousemove") {
      this.#each(entries, (entry) => ENTERS.includes(entry.type) && entry.layerIds, (entry, stopped) => {
        const matches = lookup(entry);
        const top = matches[0] ?? null;
        if (sameFeature(entry.hovered, top)) return;
        entry.hovered = top;
        if (top && !stopped.has(entry.type)) this.#tryFeatures(entry, event, matches, stopped);
      });
    }
    this.#each(entries, (entry) => entry.type === channel, (entry, stopped) => {
      if (stopped.has(channel)) return;
      if (entry.layerIds) this.#tryFeatures(entry, event, lookup(entry), stopped);
      else if (this.#invoke(entry, event, undefined) !== false) stopped.add(channel);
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

/** The event as one of these layers tells it. Stopping it stops the event of the whole map. */
const about = (event, type, features, more) => ({
  ...event, type, ...(features && { features }), ...more,
  preventDefault: () => event.preventDefault(),
  get defaultPrevented() { return event.defaultPrevented; },
});
