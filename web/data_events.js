// Tells a page when the style and the data of its map change.

/** The calls that give a source other data, or a place. */
const SOURCE_CALLS = ["addSource", "setData", "updateData", "setClusterOptions", "setImage", "setTiles", "setUrl", "refreshTiles"];
const STATE_CALLS = ["setFeatureState", "removeFeatureState"];

/** Fires `styledata` and `sourcedata`, `styledataloading` and `sourcedataloading`, and with each of them `data` or `dataloading`. */
export class DataEvents {
  #map;
  #engine;
  #isRemoved;
  #restyled = false;
  #coming = new Map(); // the sources of which the page has not heard the end, and whether they are new or got other data

  constructor(map, engine, isRemoved) {
    this.#map = map;
    this.#engine = engine;
    this.#isRemoved = isRemoved;
  }

  styleLoads() {
    this.#coming.clear();
    this.#fire("style", "loading");
  }

  styleCame() {
    const sources = this.#engine.written("sources");
    this.#restyled = false;
    this.#coming = new Map(sources.map((id) => [id, true]));
    this.#fire("style", "");
    for (const id of sources) this.#fireSource(id, "loading");
  }

  /** The style changed after it was loaded. The page hears it once for all changes before the next drawing. */
  styleChanged(call, id) {
    if (call === "setTerrain") this.#map.fire("terrain", { terrain: id ?? null });
    if (STATE_CALLS.includes(call)) return;
    if (call === "removeSource") this.#coming.delete(id);
    if (!["setData", "updateData", "refreshTiles"].includes(call)) this.#restyled = true;
    if (!SOURCE_CALLS.includes(call)) return;
    this.#coming.set(id, true);
    this.#fireSource(id, "loading");
  }

  /** A download for a source starts. */
  orders(id, tile) {
    if (!this.#coming.has(id)) this.#coming.set(id, false);
    this.#fireSource(id, "loading", tile && { tile });
  }

  /** And it is here, or cannot be had. */
  came(id, tile) { this.#fireSource(id, "", tile && { tile }); }

  /** After each drawing: only then is it known what is still on its way. */
  drawn() {
    if (this.#restyled) {
      this.#restyled = false;
      this.#fire("style", "");
    }
    if (this.#coming.size === 0 || this.#isRemoved()) return;
    const waiting = this.#engine.written("waiting");
    for (const [id, isNew] of [...this.#coming]) {
      if (waiting.includes(id) || this.#coming.get(id) !== isNew) continue;
      this.#coming.delete(id);
      for (const sourceDataType of isNew ? ["metadata", "content", "idle"] : ["idle"]) this.#fireSource(id, "", { sourceDataType });
    }
  }

  isSourceLoaded(id) { return this.#coming.get(id) !== true && !this.#engine.written("waiting").includes(id); }
  areTilesLoaded() { return ![...this.#coming.values()].includes(true) && this.#engine.written("waiting").length === 0; }

  #fireSource(id, loading, more) {
    const engine = this.#engine;
    // A source can have a lot of data in it, so it is only read when the page looks at it.
    this.#fire("source", loading, () => ({ sourceId: id, get source() { return engine.written("source", id); }, isSourceLoaded: this.isSourceLoaded(id), ...more }));
  }

  #fire(dataType, loading, about = () => ({})) {
    for (const type of [`${dataType}data${loading}`, `data${loading}`]) {
      if (!this.#isRemoved() && this.#map.listens(type)) this.#map.fire(type, Object.assign(about(), { dataType }));
    }
  }
}
