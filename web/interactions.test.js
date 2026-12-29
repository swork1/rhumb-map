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
          { type: "Feature", id: 1, properties: { name: "a" }, geometry: { type: "Point", coordinates: [0, 0] } },
          { type: "Feature", id: 2, properties: { name: "b" }, geometry: { type: "Point", coordinates: [0, 0] } },
          { type: "Feature", id: 3, properties: { name: "c" }, geometry: { type: "Point", coordinates: [20, 0] } },
        ],
      },
    },
  },
  layers: [
    { id: "bottom", type: "circle", source: "s", paint: { "circle-radius": 20 } },
    { id: "top", type: "circle", source: "s", paint: { "circle-radius": 20 } },
  ],
};

test("interactions run newest first, pass through features when returning false, and query once", async () => {
  const result = await browser.run(async ({ Map }, style) => {
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 400px; height: 200px";
    const map = new Map({ container, style, center: [0, 0], zoom: 2 });
    await map.once("idle");

    let queries = 0;
    const orig = map.queryRenderedFeatures.bind(map);
    map.queryRenderedFeatures = (...args) => { queries += 1; return orig(...args); };

    const send = (type, x, y) => {
      const r = map.getCanvasContainer().getBoundingClientRect();
      map.getCanvasContainer().dispatchEvent(new MouseEvent(type, { clientX: r.left + x, clientY: r.top + y, bubbles: true }));
    };
    const at = (lng, lat) => { const p = map.project([lng, lat]); return [p.x, p.y]; };

    // A page with only map.on does not query features for interactions.
    const log = [];
    map.on("click", () => log.push("map.on"));
    send("click", ...at(0, 0));
    const plainOnly = { log: [...log], queries };

    const dup = (() => {
      map.addInteraction("dup", { type: "click", handler: () => false });
      try { map.addInteraction("dup", { type: "click", handler: () => {} }); return false; } catch { return true; }
    })();
    const badHandler = (() => {
      try { map.addInteraction("bad", { type: "click", handler: "nope" }); return false; } catch { return true; }
    })();
    map.removeInteraction("dup");

    // Returning false walks every matching feature top to bottom, then older interactions.
    log.length = 0;
    queries = 0;
    map.addInteraction("old", { type: "click", target: { layerId: "top" }, handler: (e) => log.push(`old:${e.feature.properties.name}:${e.interaction.id}`) });
    map.addInteraction("new", {
      type: "click",
      target: { layerId: "top" },
      handler: (e) => { log.push(`new:${e.feature.properties.name}`); return false; },
    });
    send("click", ...at(0, 0));
    const passThrough = { log: [...log], queries };

    // Returning true on the second feature stops older interactions.
    map.removeInteraction("new");
    log.length = 0;
    queries = 0;
    map.addInteraction("stop-second", {
      type: "click",
      target: { layerId: "top" },
      handler: (e) => { log.push(`s:${e.feature.properties.name}`); return e.feature.properties.name === "a"; },
    });
    send("click", ...at(0, 0));
    const stopSecond = { log: [...log], queries };
    map.removeInteraction("stop-second");
    map.removeInteraction("old");

    // Whole-map interaction and multi-filter interactions.
    log.length = 0;
    map.addInteraction("whole", { type: "click", handler: () => { log.push("whole"); return false; } });
    map.addInteraction("fa", { type: "click", target: { layerId: "top" }, filter: ["==", ["get", "name"], "a"], handler: (e) => { log.push(`fa:${e.feature.properties.name}`); return false; } });
    map.addInteraction("fb", { type: "click", target: { layerId: "top" }, filter: ["==", ["get", "name"], "b"], handler: (e) => { log.push(`fb:${e.feature.properties.name}`); return false; } });
    send("click", ...at(0, 0));
    const filtered = [...log];
    map.removeInteraction("whole");
    map.removeInteraction("fa");
    map.removeInteraction("fb");

    // Hover tracks features: moving from one feature straight to another in the same layer fires leave(old) then enter(new).
    log.length = 0;
    map.addInteraction("enter", { type: "mouseenter", target: { layerId: "top" }, handler: (e) => log.push(`enter:${e.feature.properties.name}`) });
    map.addInteraction("leave", { type: "mouseleave", target: { layerId: "top" }, handler: (e) => log.push(`leave:${e.feature.properties.name}`) });
    send("mousemove", ...at(0, 0));
    send("mousemove", ...at(0, 0));
    send("mousemove", ...at(20, 0));
    send("mouseout", 0, 0);
    const hoverMove = [...log];

    // Removing the layer triggers mouseleave with the last hovered feature on the next move.
    log.length = 0;
    send("mousemove", ...at(20, 0));
    map.removeLayer("top");
    send("mousemove", ...at(20, 0));
    const hoverLayerGone = [...log];

    map.removeInteraction("enter");
    map.removeInteraction("leave");

    // mouseenter returning false (always, or only for the top feature) still fires only once per feature while moving inside it.
    log.length = 0;
    map.addInteraction("enter-false", { type: "mouseenter", target: { layerId: "bottom" }, handler: (e) => { log.push(`ef:${e.feature.properties.name}`); return false; } });
    send("mousemove", ...at(0, 0));
    send("mousemove", ...at(0, 0));
    const enterFalse = [...log];
    map.removeInteraction("enter-false");

    log.length = 0;
    map.addInteraction("enter-top-false", {
      type: "mouseenter",
      target: { layerId: "bottom" },
      handler: (e) => { log.push(`etf:${e.feature.properties.name}`); return e.feature.properties.name !== "b"; },
    });
    send("mousemove", ...at(0, 0));
    send("mousemove", ...at(0, 0));
    const enterTopFalse = [...log];
    map.removeInteraction("enter-top-false");

    const idleListens = map.listens("click") && !map.listens("mousemove") && !map.listens("mouseout");
    map.remove();
    return { plainOnly, dup, badHandler, passThrough, stopSecond, filtered, hoverMove, hoverLayerGone, enterFalse, enterTopFalse, idleListens };
  }, style);

  assert.deepEqual(result.plainOnly, { log: ["map.on"], queries: 0 });
  assert.equal(result.dup, true);
  assert.equal(result.badHandler, true);
  assert.deepEqual(result.passThrough.log, ["map.on", "new:b", "new:a", "old:b:old"]);
  assert.equal(result.passThrough.queries, 1);
  assert.deepEqual(result.stopSecond.log, ["map.on", "s:b", "s:a"]);
  assert.equal(result.stopSecond.queries, 1);
  assert.deepEqual(result.filtered, ["map.on", "fb:b", "fa:a", "whole"]);
  assert.deepEqual(result.hoverMove, ["enter:b", "leave:b", "enter:c", "leave:c"]);
  assert.deepEqual(result.hoverLayerGone, ["enter:c", "leave:c"]);
  assert.deepEqual(result.enterFalse, ["ef:b", "ef:a"]);
  assert.deepEqual(result.enterTopFalse, ["etf:b", "etf:a"]);
  assert.equal(result.idleListens, true);
});
