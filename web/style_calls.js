// The calls of a page that read and change the style of a map. What they do is worked out in `pkg/style`.

import { Moves } from "./moves.js";

export class StyleCalls extends Moves {
  #engine;
  #change;

  /** `change` takes the name of a call and what it was given, and returns the map. The rest is for `Moves`. */
  constructor(engine, { change, ...rest }) {
    super(engine, rest);
    this.#engine = engine;
    this.#change = change;
  }

  getStyle() { return this.#engine.written("style"); }
  getLayer(id) { return this.#engine.written("layer", id); }
  getLayersOrder() { return this.#engine.written("order") ?? []; }
  getFilter(id) { return this.getLayer(id)?.filter; }
  getPaintProperty(id, name) { return this.getLayer(id)?.paint?.[name]; }
  getLayoutProperty(id, name) { return this.getLayer(id)?.layout?.[name]; }
  getLayerProperty(id, name) {
    const layer = this.getLayer(id);
    if (!layer) return undefined;
    if (layer.paint && name in layer.paint) return this.getPaintProperty(id, name);
    if (layer.layout && name in layer.layout) return this.getLayoutProperty(id, name);
    return ["minzoom", "maxzoom", "filter", "source", "source-layer"].includes(name) ? layer[name] : undefined;
  }
  /** Changes a paint or layout setting, or `minzoom`, `maxzoom`, `filter`, `source` or `source-layer`. */
  setLayerProperty(id, name, value) { return this.#change("setLayerProperty", id, name, value); }

  /** Where the heights of the ground come from: `{ source, exaggeration }`, or nothing for flat ground. */
  setTerrain(terrain) { return this.#change("setTerrain", terrain); }
  getTerrain() { return this.getStyle()?.terrain ?? null; }

  /** What is above the horizon of a tilted map, and its fog: `sky` of a style, or nothing. */
  setSky(sky) { return this.#change("setSky", sky); }
  getSky() { return this.getStyle()?.sky; }

  /** Fog above the horizon and over far ground, drawn as `sky`: `fog` of a style, or nothing. */
  setFog(fog) { return this.#change("setFog", fog); }
  getFog() { return this.getStyle()?.fog ?? null; }

  /** The light that falls on buildings: `light` of a style, or nothing for the usual one. */
  setLight(light) { return this.#change("setLight", light); }
  getLight() { return this.getStyle()?.light; }

  /** How long paint changes wait and last (`{ duration, delay }`). Left out parts keep their value. */
  setTransition(transition) { return this.#change("setTransition", transition); }
  getTransition() { const s = this.getStyle(); return s ? { duration: s.transition?.duration ?? 300, delay: s.transition?.delay ?? 0 } : null; }

  /** `mercator` and `globe` are drawn where their layers allow it; what cannot be drawn warns. */
  setProjection(projection) { return this.#change("setProjection", projection); }
  getProjection() {
    const p = this.getStyle()?.projection;
    if (p == null) return { name: "mercator", type: "mercator" };
    const type = typeof p === "string" ? p : p.type ?? p.name ?? "mercator";
    return Array.isArray(type) ? { type } : { name: (typeof p !== "string" && p.name) || type, type };
  }

  /** Values for all of the style, which its layers use with `["global-state", name]`. `null` is the default that the style has. */
  setGlobalStateProperty(name, value) { return this.#change("setGlobalStateProperty", name, value); }
  getGlobalState() { return this.#engine.written("state") ?? {}; }

  /** What the page says about one feature, which paint settings use with `["feature-state", name]`: `{ source, sourceLayer, id }`, and an object. */
  setFeatureState(feature, state) { return this.#change("setFeatureState", feature, state); }
  getFeatureState(feature) { return this.#engine.written("feature", JSON.stringify(feature)) ?? {}; }
  /** Forgets what is under this name, or all about the feature, or without an `id` about all of the layer. */
  removeFeatureState(feature, name) { return this.#change("removeFeatureState", feature, name); }

  /** Forgets all about the features of a source, or of one layer of it: `{ source, sourceLayer }`. */
  resetFeatureStates({ source, sourceLayer }) { return this.removeFeatureState({ source, sourceLayer }); }

  /** Where the letters of words come from: an address with `{fontstack}` and `{range}`, or nothing for the fonts of the device. */
  setGlyphsUrl(url) { return this.#change("setGlyphs", url); }
  getGlyphsUrl() { return this.getStyle()?.glyphs ?? null; }
  setGlyphs(url) { return this.setGlyphsUrl(url); }
  getGlyphs() { return this.getGlyphsUrl(); }

  /** Replaces the style's sprite sheet or sheets (`null` removes all). Images added by the page stay. */
  setSprite(url) { return this.#change("setSprite", url); }
  getSprite() { const s = this.getStyle()?.sprite; return !s ? [] : typeof s === "string" ? [{ id: "default", url: s }] : s; }
  /** Adds a named sprite sheet to the style. Its icons get the prefix `id:` unless `id` is `"default"`. */
  addSprite(id, url) { return this.#change("setSprite", [...this.getSprite(), { id, url }]); }
  removeSprite(id) { return this.#change("setSprite", this.getSprite().filter((one) => one.id !== id)); }

  /** `before` is the id of the layer that comes on top of it. Without one, it goes on top of all. */
  addLayer(layer, before) { return this.#change("addLayer", layer, before); }
  moveLayer(id, before) { return this.#change("moveLayer", id, before); }
  removeLayer(id) { return this.#change("removeLayer", id); }
  setLayerZoomRange(id, least, most) { return this.#change("setLayerZoomRange", id, least, most); }
  setFilter(id, filter) { return this.#change("setFilter", id, filter); }
  setPaintProperty(id, name, value) { return this.#change("setPaintProperty", id, name, value); }
  setLayoutProperty(id, name, value) { return this.#change("setLayoutProperty", id, name, value); }
}
