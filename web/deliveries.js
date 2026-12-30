// Downloads what the engine orders, and gives it to the engine or the graphics card.

import { readPicture } from "./pictures.js";

/** Whatever goes wrong is told to the engine. Returns whether it got an answer: not when the download was stopped, or the map is gone. */
export async function deliver({ number, url, start, end, picture, raster, heights, tile, kind, letter, font }, { engine, downloads, placed, pictures, fonts, addRaster, isRemoved, again }) {
  if (tile && !raster) engine.expectWork();
  try {
    if (kind === "Page") {
      await placed.bring(number, url);
      return !isRemoved();
    }
    const part = await downloads.part(url, start, end, number, tile, kind);
    if (!part) return false;
    if (part.expires) setTimeout(() => { if (!isRemoved()) again(); }, Math.max(0, part.expires - performance.now()));
    if (kind === "FontFace") {
      const epoch = downloads.epoch;
      const face = new FontFace(letter, part.bytes, font ? { featureSettings: `"${font}" 1` } : undefined);
      await face.load();
      if (isRemoved() || downloads.epoch !== epoch) return false;
      document.fonts.add(face);
      fonts.add(face);
      engine.give(number, true, new Uint8Array());
      return !isRemoved();
    }
    if (part.missing) engine.refuse(number, "");
    else if (!picture || (raster && part.bytes.length === 0)) engine.give(number, part.whole, part.bytes, part.expires);
    else if (heights) {
      const pixels = await readPicture(part.bytes, { premultiplyAlpha: "none", colorSpaceConversion: "none" });
      if (!isRemoved()) engine.giveHeights(number, pixels, part.expires);
    } else if (raster) {
      const bitmap = await createImageBitmap(new Blob([part.bytes]));
      try {
        if (!isRemoved()) addRaster(number, bitmap, part.expires);
      } finally {
        bitmap.close();
      }
    } else {
      const pixels = await readPicture(part.bytes);
      if (isRemoved()) return false;
      pictures.add(number, pixels);
      engine.givePicture(number, pixels, part.expires);
    }
  } catch (error) {
    if (!isRemoved()) engine.refuse(number, error.message);
  }
  return !isRemoved();
}
