// The calls of a page that add, remove and ask about the sources of a style.

import { geojsonSource } from "./geojson_source.js";
import { ImageCalls } from "./image_calls.js";

const TILES = ["vector", "raster", "raster-dem"];

export class SourceCalls extends ImageCalls {
  #engine;
  #context;

  /** `change` changes the style, `size` gives the size of the map, `placed` the pictures that lie on it, and `isRemoved` says whether it is gone. */
  constructor(engine, context) {
    super(engine, context);
    this.#engine = engine;
    this.#context = context;
  }

  /** What a source is, or `undefined`. GeoJSON changes with `setData`, tile sources with `setTiles` and `setUrl`. */
  getSource(id) {
    const source = this.#engine.written("source", id);
    const placed = this.#context.placed();
    if (["image", "canvas", "video"].includes(source?.type)) return placed.source(id, source);
    if (TILES.includes(source?.type)) {
      const latest = () => this.#engine.written("source", id) ?? source;
      const sync = (own, call, value) => {
        this.#context.change(call, id, value);
        delete own.url;
        delete own.tiles;
        Object.assign(own, latest());
        return own;
      };
      const own = {
        id, ...source,
        serialize: () => ({ ...latest() }),
        setTiles: (tiles) => sync(own, "setTiles", tiles),
        setUrl: (url) => sync(own, "setUrl", url),
      };
      return own;
    }
    if (source?.type !== "geojson") return source && { id, ...source };
    const ask = (question) => (this.#context.isRemoved() ? "the map is removed" : this.#engine.querySource(question, this.#context.size()));
    return geojsonSource(id, source, (...call) => this.#context.change(...call), ask, () => this.#engine.written("source", id)?.data);
  }

  addSource(id, source) {
    this.#context.placed().take(id, source);
    return this.#context.change("addSource", id, source);
  }

  removeSource(id) {
    this.#context.change("removeSource", id);
    if (!this.#engine.written("source", id)) this.#context.placed().forget(id);
    return this;
  }

  /** Downloads the tiles of a source again, all of them or only `tileIds` (`{ x, y, z }`). */
  refreshTiles(sourceId, tileIds) { return this.#context.change("refreshTiles", sourceId, tileIds); }
}
