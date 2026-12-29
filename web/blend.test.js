import assert from "node:assert/strict";
import { after, test } from "node:test";
import { openBrowser } from "../tests/browser/open_browser.js";

const browser = await openBrowser();
after(() => browser.close());

async function draw({ Map }) {
  const container = document.body.appendChild(document.createElement("div"));
  container.style.cssText = "width: 64px; height: 64px";
  const square = (left, right) => ({ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [[[left, -40], [right, -40], [right, 40], [left, 40], [left, -40]]] } });
  const map = new Map({
    container, center: [0, 0], zoom: 0, attributionControl: false, preserveDrawingBuffer: true,
    style: {
      version: 8,
      sources: { two: { type: "geojson", data: { type: "FeatureCollection", features: [square(-60, 20), square(-20, 60)] } } },
      layers: [
        { id: "back", type: "background", paint: { "background-color": "#80ff40" } },
        { id: "two", type: "fill", source: "two", paint: { "fill-color": "#f00", "fill-layer-opacity": 0.5, "fill-layer-opacity-transition": { duration: 0 } } },
      ],
    },
  });
  const errors = [];
  map.on("error", ({ error }) => errors.push(error.message));
  const gl = map.getCanvas().getContext("webgl2");
  const read = async () => {
    map.triggerRepaint();
    await map.once("idle");
    const { width, height } = map.getCanvas();
    return [-7, 0].map((x) => {
      const one = new Uint8Array(4);
      gl.readPixels(width / 2 + x, height / 2, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, one);
      return [...one];
    });
  };
  const clear = await read();
  map.setPaintProperty("two", "fill-layer-opacity", 1);
  map.setPaintProperty("two", "fill-layer-blend", "multiply");
  const darker = await read();
  container.style.width = "100px";
  map.resize();
  const wider = await read();
  map.setPaintProperty("two", "fill-layer-blend", "difference");
  const other = await read();
  map.remove();
  return { clear, darker, wider, other, errors };
}

test("a layer as a whole is seen through, or blends with what is below, also when the map gets another size", async () => {
  const seen = await browser.run(draw);
  assert.deepEqual(seen.errors, []);
  // Where two areas lie over each other, it is the same as beside that.
  const near = (all, color) => { for (const one of all) one.forEach((n, i) => assert.ok(Math.abs(n - color[i]) <= 1, `${one} is not ${color}`)); };
  near(seen.clear, [192, 128, 32, 255]);
  near(seen.darker, [128, 0, 0, 255]);
  assert.deepEqual(seen.wider, seen.darker);
  near(seen.other, [127, 255, 64, 255]);
});
