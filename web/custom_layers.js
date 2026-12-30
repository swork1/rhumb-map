// The page's custom layers: keeps them, tells them when they come and go, and draws them with WebGL.

const plain = (value, seen = new Set()) => {
  if (value === null || typeof value !== "object") return !["function", "symbol", "bigint"].includes(typeof value);
  if (seen.has(value)) return false;
  seen.add(value);
  const ok = Array.isArray(value) ? value.every((one) => plain(one, seen)) : Object.getPrototypeOf(value) === Object.prototype && Object.values(value).every((one) => plain(one, seen));
  seen.delete(value);
  return ok;
};

/** What of a custom layer goes into the style: only the fields a style knows, and metadata or slot only when they are plain. */
export function customLayerJSON(layer) {
  const clean = {};
  for (const name of ["id", "type", "renderingMode", "minzoom", "maxzoom"]) if (layer[name] !== undefined) clean[name] = layer[name];
  for (const name of ["metadata", "slot"]) if (layer[name] !== undefined && plain(layer[name])) clean[name] = layer[name];
  return clean;
}

export class CustomLayers {
  #map;
  #gl;
  #camera;
  #layers = new Map();
  constructor(map, gl, camera) { this.#map = map; this.#gl = gl; this.#camera = camera; }
  any() { return this.#layers.size > 0; }
  get(id) { return this.#layers.get(id); }
  #tell(act) { try { act(); } catch (error) { this.#map.fire("error", { error }); } }
  add(layer) {
    this.#layers.set(layer.id, layer);
    this.#tell(() => layer.onAdd?.(this.#map, this.#gl));
  }
  remove(id) {
    const layer = this.#layers.get(id);
    if (!layer) return;
    this.#layers.delete(id);
    this.#tell(() => layer.onRemove?.(this.#map, this.#gl));
  }
  clear() { for (const id of [...this.#layers.keys()]) this.remove(id); }
  prerender(gl, id) {
    const layer = this.#layers.get(id);
    if (layer?.prerender) this.#tell(() => layer.prerender(gl, this.#camera()));
  }
  /** `mode` is 0 on the screen, 1 on the screen with terrain, and 2 into a terrain tile. */
  draw(gl, id, mode, extra) {
    const layer = this.#layers.get(id);
    if (!layer) return;
    this.#tell(() => {
      if (mode === 2) {
        if (layer.renderToTerrainTile) layer.renderToTerrainTile(gl, { tileID: { canonical: { x: extra[1], y: extra[2], z: extra[0] }, wrap: extra[3] }, width: extra[4], height: extra[5] });
      } else if (!(mode === 1 && layer.renderToTerrainTile)) layer.render(gl, this.#camera());
    });
  }
}
