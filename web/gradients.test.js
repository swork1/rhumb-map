import assert from "node:assert/strict";
import { after, test } from "node:test";
import { openBrowser } from "../tests/browser/open_browser.js";

const browser = await openBrowser();
after(() => browser.close());

async function draw({ Map }) {
  const container = document.body.appendChild(document.createElement("div"));
  container.style.cssText = "width: 64px; height: 64px";
  const map = new Map({
    container, center: [0, 0], zoom: 0, attributionControl: false, preserveDrawingBuffer: true,
    style: {
      version: 8,
      sources: { trail: { type: "geojson", lineMetrics: true, data: { type: "LineString", coordinates: [[-20, 0], [20, 0]] } } },
      layers: [{ id: "trail", type: "line", source: "trail", paint: { "line-width": 10, "line-opacity": ["case", ["has", "x"], 0, 1], "line-gradient": ["step", ["line-progress"], "#f00", 0.501, "#00f"] } }],
    },
  });
  const errors = [];
  map.on("error", ({ error }) => errors.push(error.message));
  const gl = map.getCanvas().getContext("webgl2");
  const read = async (x) => {
    await map.once("idle");
    const one = new Uint8Array(4);
    gl.readPixels(x, 32, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, one);
    return [...one];
  };
  const far = [await read(28)];
  map.triggerRepaint();
  far.push(await read(36));
  // A thousandth of the line is wide here, so the border is a little to the right.
  map.jumpTo({ zoom: 8 });
  const near = [await read(40)];
  map.jumpTo({ zoom: 8, center: [0.08, 0] });
  near.push(await read(36));
  map.setPaintProperty("trail", "line-gradient", ["interpolate", ["linear"], ["line-progress"], 0, "#000", 1, "#0f0"]);
  const even = await read(32);
  const loss = gl.getExtension("WEBGL_lose_context");
  const back = new Promise((resolve) => map.getCanvas().addEventListener("webglcontextrestored", resolve));
  loss.loseContext();
  await new Promise((resolve) => setTimeout(resolve, 50));
  loss.restoreContext();
  await back;
  const again = await read(32);
  map.remove();
  return { far, near, even, again, errors };
}

test("a line changes its color along its length, with sharp borders at every zoom", async () => {
  const seen = await browser.run(draw);
  const [red, blue] = [[255, 0, 0, 255], [0, 0, 255, 255]];
  assert.deepEqual(seen.errors, []);
  assert.deepEqual(seen.far, [red, blue]);
  assert.deepEqual(seen.near, [red, blue]);
  assert.ok(Math.abs(seen.even[1] - 128) < 3 && seen.even[0] === 0, `${seen.even}`);
  assert.deepEqual(seen.again, seen.even);
});
