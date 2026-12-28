// Draws a sample map with our library and with MapLibre, and compares the pictures.

import pixelmatch from "/pixelmatch/index.js";
import * as rhumb from "/web/index.js";
import * as maplibre from "/library/dist/maplibre-gl.mjs";
import { readMap, showPixels } from "/compat/picture.js";

const THRESHOLD = 0.1285; // As in MapLibre's own tests.
maplibre.setWorkerUrl("/library/dist/maplibre-gl-worker.mjs");

export async function draw({ width, height, center, zoom, pixelRatio = 1, layers, ours, theirs }) {
  const pictures = [];
  for (const [library, source] of [[rhumb, ours], [maplibre, theirs.tiles ? { ...theirs, tiles: theirs.tiles.map((url) => location.origin + url) } : theirs]]) {
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = `width: ${width}px; height: ${height}px`;
    const drawing = { antialias: false, preserveDrawingBuffer: true };
    // Some samples have dots and lines in a layer. MapLibre fills those too, and we do not.
    const areas = layers.map((layer) => (library === maplibre && layer.type === "fill" ? { filter: ["==", ["geometry-type"], "Polygon"], ...layer } : layer));
    const style = { version: 8, sources: { sample: source }, layers: areas };
    const options = { container, style, center, zoom, pixelRatio, interactive: false, attributionControl: false };
    const map = new library.Map(library === rhumb ? { ...options, fadeDuration: 0, ...drawing } : { ...options, fadeDuration: 0, canvasContextAttributes: drawing });
    const failure = new Promise((_, reject) => map.on("error", ({ error }) => { if (error.status !== 404) reject(error); }));
    await Promise.race([map.once("idle"), failure]);
    pictures.push(readMap(map));
    map.remove();
    container.remove();
  }
  const [got, wanted] = pictures;
  if (got.width !== wanted.width || got.height !== wanted.height) throw new Error("the pictures have different sizes");
  const colors = new Set(new Uint32Array(got.data.buffer)).size;
  const differs = new Uint8Array(got.data.length);
  const count = pixelmatch(got.data, wanted.data, differs, got.width, got.height, { threshold: THRESHOLD });
  let most = 0;
  for (let i = 0; i < got.data.length; i++) most = Math.max(most, Math.abs(got.data[i] - wanted.data[i]));
  return { part: count / (got.width * got.height), most, colors, pictures: [wanted, got, { ...got, data: differs }].map(showPixels) };
}
