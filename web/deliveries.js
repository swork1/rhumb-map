// Downloads what the engine orders, and gives it to the engine or the graphics card.

import { readPicture } from "./pictures.js";

/** Whatever goes wrong is told to the engine. Returns whether it got an answer: not when the download was stopped, or the map is gone. */
export async function deliver({ number, url, start, end, picture, raster, heights, tile, kind }, { engine, downloads, placed, pictures, addRaster, isRemoved }) {
  if (tile && !raster) engine.expectWork();
  try {
    if (kind === "Page") {
      await placed.bring(number, url);
      return !isRemoved();
    }
    const part = await downloads.part(url, start, end, number, tile, kind);
    if (!part) return false;
    if (part.missing) engine.withText("map_refuse", "", BigInt(number));
    else if (!picture || (raster && part.bytes.length === 0)) engine.give(number, part.whole, part.bytes);
    else if (heights) {
      const pixels = await readPicture(part.bytes, { premultiplyAlpha: "none", colorSpaceConversion: "none" });
      if (!isRemoved()) engine.withBytes("map_give_heights", pixels.data, BigInt(number), pixels.width, pixels.height);
    } else if (raster) {
      const bitmap = await createImageBitmap(new Blob([part.bytes]));
      try {
        if (!isRemoved()) addRaster(number, bitmap);
      } finally {
        bitmap.close();
      }
    } else {
      const pixels = await readPicture(part.bytes);
      if (isRemoved()) return false;
      pictures.add(number, pixels);
      engine.call("map_give_picture", BigInt(number), pixels.width, pixels.height);
    }
  } catch (error) {
    if (!isRemoved()) engine.withText("map_refuse", error.message, BigInt(number));
  }
  return !isRemoved();
}
