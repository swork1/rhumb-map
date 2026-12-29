import assert from "node:assert/strict";
import { after, test } from "node:test";
import { openBrowser } from "../tests/browser/open_browser.js";

const browser = await openBrowser();
after(() => browser.close());

const style = {
  version: 8,
  sources: {
    s: {
      type: "geojson",
      data: {
        type: "FeatureCollection",
        features: [
          { type: "Feature", properties: { name: "a" }, geometry: { type: "Point", coordinates: [0, 0] } },
          { type: "Feature", properties: { name: "b" }, geometry: { type: "Point", coordinates: [0, 0] } },
        ],
      },
    },
  },
  layers: [
    { id: "bottom", type: "circle", source: "s", paint: { "circle-radius": 20 } },
    { id: "top", type: "circle", source: "s", paint: { "circle-radius": 20 } },
  ],
};

test("interactions run newest first, stop older ones, leave map.on alone, and query once", async () => {
  const result = await browser.run(async ({ Map }, style) => {
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 200px; height: 200px";
    const map = new Map({ container, style, center: [0, 0], zoom: 1 });
    await map.once("idle");

    let queries = 0;
    const orig = map.queryRenderedFeatures.bind(map);
    map.queryRenderedFeatures = (...args) => { queries += 1; return orig(...args); };

    const log = [];
    const click = (x = 100, y = 100) => {
      const r = map.getCanvasContainer().getBoundingClientRect();
      map.getCanvasContainer().dispatchEvent(new MouseEvent("click", { clientX: r.left + x, clientY: r.top + y, bubbles: true }));
    };
    const move = (x, y) => {
      const r = map.getCanvasContainer().getBoundingClientRect();
      map.getCanvasContainer().dispatchEvent(new MouseEvent("mousemove", { clientX: r.left + x, clientY: r.top + y, bubbles: true }));
    };

    const dup = (() => {
      map.addInteraction("dup", { type: "click", handler: () => false });
      try { map.addInteraction("dup", { type: "click", handler: () => {} }); return false; } catch { return true; }
    })();
    const badHandler = (() => {
      try { map.addInteraction("bad", { type: "click", handler: "nope" }); return false; } catch { return true; }
    })();

    map.on("click", () => log.push("map.on"));
    map.addInteraction("old", { type: "click", target: { layerId: ["bottom", "top"] }, handler: (e) => log.push(`old:${e.feature.layer.id}:${e.interaction.id}`) });
    map.addInteraction("mid", { type: "click", target: { layerId: "bottom" }, handler: (e) => { log.push(`mid:${e.feature.layer.id}`); return false; } });
    map.addInteraction("whole", { type: "click", handler: () => { log.push("whole"); return false; } });

    click();
    const afterFirst = { log: [...log], queries };

    log.length = 0;
    queries = 0;
    map.addInteraction("stop", { type: "click", target: { layerId: "top" }, handler: (e) => { log.push(`stop:${e.feature.properties.name}`); return true; } });
    click();
    const afterStop = { log: [...log], queries };

    map.removeInteraction("stop");
    map.removeInteraction("old");
    map.removeInteraction("mid");
    map.removeInteraction("whole");
    map.removeInteraction("dup");

    // Filters: both evaluated in one pass, no extra query.
    log.length = 0;
    map.addInteraction("fa", { type: "click", target: { layerId: "top" }, filter: ["==", ["get", "name"], "a"], handler: (e) => { log.push(`fa:${e.feature.properties.name}`); return false; } });
    map.addInteraction("fb", { type: "click", target: { layerId: "top" }, filter: ["==", ["get", "name"], "b"], handler: (e) => { log.push(`fb:${e.feature.properties.name}`); return false; } });
    click();
    const afterFilter = [...log];
    map.removeInteraction("fa");
    map.removeInteraction("fb");

    // Hover enter / leave
    log.length = 0;
    map.addInteraction("enter", { type: "mouseenter", target: { layerId: "top" }, handler: (e) => log.push(`enter:${e.feature.layer.id}`) });
    map.addInteraction("leave", { type: "mouseleave", target: { layerId: "top" }, handler: () => log.push("leave") });
    move(100, 100);
    move(101, 101);
    move(0, 0);
    const afterHover = [...log];
    map.removeInteraction("enter");
    map.removeInteraction("leave");

    // No listeners left after removing all interactions.
    const idleListens = map.listens("click") && !map.listens("mousemove") && !map.listens("mouseout");
    map.remove();
    return { dup, badHandler, afterFirst, afterStop, afterFilter, afterHover, idleListens };
  }, style);

  assert.equal(result.dup, true);
  assert.equal(result.badHandler, true);
  assert.deepEqual(result.afterFirst.log, ["whole", "mid:bottom", "old:top:old", "map.on"]);
  assert.equal(result.afterFirst.queries, 1);
  assert.deepEqual(result.afterStop.log, ["stop:b", "map.on"]);
  assert.equal(result.afterStop.queries, 1);
  assert.deepEqual(result.afterFilter, ["map.on", "fb:b", "fa:a"]);
  assert.deepEqual(result.afterHover, ["enter:top", "leave"]);
  assert.equal(result.idleListens, true);
});
