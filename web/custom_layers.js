// The page's custom layers: keeps them, tells them when they come and go, and draws them with WebGL.

const plain = (value, seen = new Set()) => {
  if (value === null || ["string", "number", "boolean", "undefined"].includes(typeof value)) return true;
  if (typeof value !== "object" || seen.has(value)) return false;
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
  #report(error) { this.#map.fire("error", { error }); }
  add(layer) {
    this.#layers.set(layer.id, layer);
    try { layer.onAdd?.(this.#map, this.#gl); } catch (error) { this.#report(error); }
  }
  remove(id) {
    const layer = this.#layers.get(id);
    if (!layer) return;
    this.#layers.delete(id);
    try { layer.onRemove?.(this.#map, this.#gl); } catch (error) { this.#report(error); }
  }
  clear() { for (const id of [...this.#layers.keys()]) this.remove(id); }
  prerender(gl, id) {
    const layer = this.#layers.get(id);
    if (!layer?.prerender) return;
    try { layer.prerender(gl, this.#camera()); } catch (error) { this.#report(error); }
  }
  /** `mode` is 0 on the screen, 1 on the screen with terrain, and 2 into a terrain tile. */
  draw(gl, id, mode, extra) {
    const layer = this.#layers.get(id);
    if (!layer) return;
    try {
      if (mode === 2) {
        if (layer.renderToTerrainTile) layer.renderToTerrainTile(gl, { tileID: { canonical: { x: extra[1], y: extra[2], z: extra[0] }, wrap: extra[3] }, width: extra[4], height: extra[5] });
      } else if (!(mode === 1 && layer.renderToTerrainTile)) layer.render(gl, this.#camera());
    } catch (error) { this.#report(error); }
  }
}
