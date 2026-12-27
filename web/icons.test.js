import assert from "node:assert/strict";
import { after, test } from "node:test";
import { openBrowser } from "../tests/browser/open_browser.js";

const browser = await openBrowser({});
after(() => browser.close());

// Every function below runs in the page, so each has to bring all it needs.

test("icons are drawn at their places, and follow what happens to their images", async () => {
  const seen = await browser.run(async ({ Map }) => {
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 100px; height: 100px";
    const plain = (color, width = 20, height = 20) => {
      const image = new ImageData(width, height);
      for (let i = 0; i < image.data.length; i += 4) image.data.set(color, i);
      return image;
    };
    const place = (lng, icon) => ({ type: "Feature", properties: { icon }, geometry: { type: "Point", coordinates: [lng, 0] } });
    const map = new Map({ container, pixelRatio: 1, preserveDrawingBuffer: true, zoom: 1, style: { version: 8,
      sources: { places: { type: "geojson", data: { type: "FeatureCollection", features: [place(0, "a"), place(10, "b")] } } },
      layers: [{ id: "icons", type: "symbol", source: "places", layout: { "icon-image": ["get", "icon"], "icon-allow-overlap": true } }] } });
    // 10 degrees are 28 pixels at this zoom.
    const look = async () => {
      await map.once("idle");
      const gl = map.getCanvas().getContext("webgl2");
      return [50, 78].map((x) => {
        const pixel = new Uint8Array(4);
        gl.readPixels(x, 50, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
        return pixel.join();
      });
    };
    const missing = [];
    map.on("styleimagemissing", ({ id }) => {
      missing.push(id);
      if (id === "a") map.addImage("a", plain([255, 0, 0, 255]));
    });
    const seen = [await look()];
    map.addImage("b", plain([0, 0, 255, 255]));
    seen.push(await look());
    map.updateImage("a", plain([0, 255, 0, 255]));
    seen.push(await look());
    map.removeImage("a").addImage("a", plain([255, 255, 255, 255], 40, 40), { pixelRatio: 2, sdf: true });
    map.setPaintProperty("icons", "icon-color", "#ff00ff");
    seen.push(await look());
    map.setLayoutProperty("icons", "icon-offset", [28, 0]).setPaintProperty("icons", "icon-opacity", ["match", ["get", "icon"], "a", 1, 0]);
    seen.push(await look());
    map.remove();
    return { seen, missing };
  });
  const [none, red, blue, green, pink] = ["0,0,0,0", "255,0,0,255", "0,0,255,255", "0,255,0,255", "255,0,255,255"];
  assert.deepEqual(seen, { seen: [[red, none], [red, blue], [green, blue], [pink, blue], [none, pink]], missing: ["a", "b"] });
});

test("icons come back after the graphics card lost them", async () => {
  const seen = await browser.run(async ({ Map }) => {
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 100px; height: 100px";
    const map = new Map({ container, preserveDrawingBuffer: true, style: { version: 8,
      sources: { place: { type: "geojson", data: { type: "Point", coordinates: [0, 0] } } },
      layers: [{ id: "icons", type: "symbol", source: "place", layout: { "icon-image": "a", "icon-allow-overlap": true } }] } });
    map.addImage("a", { width: 10, height: 10, data: new Uint8Array(400).fill(255) });
    await map.once("idle");
    const gl = map.getCanvas().getContext("webgl2");
    const look = () => { const pixel = new Uint8Array(4); gl.readPixels(50, 50, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel); return pixel.join(); };
    const before = look();
    const lose = gl.getExtension("WEBGL_lose_context");
    const lost = new Promise((resolve) => map.getCanvas().addEventListener("webglcontextlost", resolve, { once: true }));
    lose.loseContext();
    await lost;
    await new Promise((resolve) => setTimeout(resolve));
    lose.restoreContext();
    await map.once("idle");
    const after = look();
    map.remove();
    return [before, after];
  });
  assert.deepEqual(seen, ["255,255,255,255", "255,255,255,255"]);
});
