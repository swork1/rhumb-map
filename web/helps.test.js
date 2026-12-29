import assert from "node:assert/strict";
import { after, test } from "node:test";
import { openBrowser } from "../tests/browser/open_browser.js";

const browser = await openBrowser();
after(() => browser.close());

/** Runs in the page: the color of the pixel in the corner of a tile, and what the switches say, as they are turned on and off. */
async function use({ Map }) {
  const container = document.body.appendChild(document.createElement("div"));
  container.style.cssText = "width: 200px; height: 200px";
  const data = { type: "Point", coordinates: [0, 0] };
  const style = { version: 8, sources: { s: { type: "geojson", data } }, layers: [{ id: "c", type: "circle", source: "s", paint: { "circle-opacity": 0 } }] };
  const map = new Map({ container, style, center: [0, 0], zoom: 3, preserveDrawingBuffer: true });
  await map.once("idle");
  map.setPadding({ top: 50 });
  const look = async () => {
    await map.once("render");
    const canvas = document.createElement("canvas");
    Object.assign(canvas, { width: map.getCanvas().width, height: map.getCanvas().height });
    const page = canvas.getContext("2d");
    page.drawImage(map.getCanvas(), 0, 0);
    const { data } = page.getImageData(0, 0, canvas.width, canvas.height);
    let red = 0;
    for (let i = 0; i < data.length; i += 4) if (data[i] === 255 && data[i + 1] === 0 && data[i + 2] === 0) red += 1;
    return { red: red > 0, says: [map.showPadding, map.showCollisionBoxes, map.showTileBoundaries] };
  };
  const seen = [];
  for (const [name, on] of [["showTileBoundaries", true], ["showTileBoundaries", false], ["showPadding", 1], ["showCollisionBoxes", true]]) {
    map[name] = on;
    seen.push(await look());
  }
  map.remove();
  return seen;
}

test("a page can see where tiles and the padding are", async () => {
  assert.deepEqual(await browser.run(use), [
    { red: true, says: [false, false, true] },
    { red: false, says: [false, false, false] },
    { red: true, says: [true, false, false] },
    { red: true, says: [true, true, false] },
  ]);
});
