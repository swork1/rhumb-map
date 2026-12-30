// The page's custom layers: keeps them, tells them when they come and go, and draws them with WebGL.
export class CustomLayers {
  #map;
  #gl;
  #layers = new Map();
  constructor(map, gl) { this.#map = map; this.#gl = gl; }
  add(layer) { this.#layers.set(layer.id, layer); layer.onAdd?.(this.#map, this.#gl); }
  remove(id) { const layer = this.#layers.get(id); if (layer) { this.#layers.delete(id); layer.onRemove?.(this.#map, this.#gl); } }
  clear() { for (const id of [...this.#layers.keys()]) this.remove(id); }
  /** `mode` is 0 on the screen, 1 on the screen with terrain, and 2 into a terrain tile. */
  draw(gl, id, mode, extra) {
    const layer = this.#layers.get(id);
    if (!layer) return;
    if (mode === 2) {
      if (layer.renderToTerrainTile) layer.renderToTerrainTile(gl, { tileID: { canonical: { x: extra[1], y: extra[2], z: extra[0] }, wrap: extra[3] }, width: extra[4], height: extra[5] });
    } else if (!(mode === 1 && layer.renderToTerrainTile)) layer.render(gl, { modelViewProjectionMatrix: extra });
  }
}
