// The page's custom layers: keeps them, tells them when they come and go, and draws them with WebGL.
export function makeCustomLayers(map, gl, camera) {
  const layers = new Map(), tell = (act) => { try { act(); } catch (error) { map.fire("error", { error }); } };
  const remove = (id) => { const layer = layers.get(id); if (!layer) return; layers.delete(id); tell(() => layer.onRemove?.(map, gl)); };
  return {
    any: () => layers.size > 0, get: (id) => layers.get(id), remove,
    add(layer) { layers.set(layer.id, layer); tell(() => layer.onAdd?.(map, gl)); },
    clear() { for (const id of [...layers.keys()]) remove(id); },
    prerender(gl, id) { const layer = layers.get(id); if (layer?.prerender) tell(() => layer.prerender(gl, camera())); },
    /** `mode` is 0 on the screen, 1 on the screen with terrain, and 2 into a terrain tile. */
    draw(gl, id, mode, extra) {
      const layer = layers.get(id);
      if (layer) tell(() => mode === 2 ? layer.renderToTerrainTile?.(gl, { tileID: { canonical: { x: extra[1], y: extra[2], z: extra[0] }, wrap: extra[3] }, width: extra[4], height: extra[5] }) : !(mode === 1 && layer.renderToTerrainTile) && layer.render(gl, camera()));
    },
  };
}
