// The layers that a page draws itself. A map keeps them here, and tells them when they come, go, and have to draw.

export class CustomLayers {
  #map;
  #gl;
  #camera;
  #layers = new Map();

  /** `camera()` gives what `render` and `prerender` get after `gl`. */
  constructor(map, gl, camera) {
    this.#map = map;
    this.#gl = gl;
    this.#camera = camera;
  }

  any() { return this.#layers.size > 0; }
  get(id) { return this.#layers.get(id); }

  add(layer) {
    this.#layers.set(layer.id, layer);
    this.#tell(() => layer.onAdd?.(this.#map, this.#gl));
  }

  remove(id) {
    const layer = this.#layers.get(id);
    this.#layers.delete(id);
    this.#tell(() => layer?.onRemove?.(this.#map, this.#gl));
  }

  clear() { for (const id of [...this.#layers.keys()]) this.remove(id); }

  /** `mode` is 0 on the screen, 1 on the screen with hills, 2 into the picture of a tile of the ground, and 3 before all layers. */
  draw(id, mode, extra) {
    const gl = this.#gl;
    const layer = this.#layers.get(id);
    this.#tell(() => {
      if (mode === 3) layer?.prerender?.(gl, this.#camera());
      else if (mode === 2) {
        const [z, x, y, wrap, width, height] = extra;
        layer?.renderToTerrainTile?.(gl, { tileID: { canonical: { x, y, z }, wrap }, width, height });
      } else if (mode === 0 || !layer?.renderToTerrainTile) layer?.render(gl, this.#camera());
    });
  }

  /** An error of the page does not stop the map. */
  #tell(act) {
    try {
      act();
    } catch (error) {
      this.#map.fire("error", { error });
    }
  }
}
