import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, test } from "node:test";
import { openBrowser } from "../tests/browser/open_browser.js";

// `scripts/setup-samples.sh` puts it there.
const [, commit] = /RHUMB_TILE_COMMIT=(\w+)/.exec(readFileSync(new URL("../scripts/pins.sh", import.meta.url), "utf8"));
const island = readFileSync(new URL(`../.cache/samples/${commit}/island.rhumb`, import.meta.url));
const browser = await openBrowser({ files: { "/island.rhumb": island } });
after(() => browser.close());

// Every function below runs in the page, so each has to bring all it needs.

test("a page finds the features of a map file, and places on the screen", async () => {
  const seen = await browser.run(async ({ Map }) => {
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 256px; height: 256px";
    const style = { version: 8, sources: { map: { type: "vector", url: "/island.rhumb" } }, layers: [
      { id: "land", type: "fill", source: "map", "source-layer": "land" }] };
    const map = new Map({ container, style, center: [-61.875, 27.7], zoom: 2 });
    const early = map.queryRenderedFeatures([128, 128]);
    await map.once("idle");
    const errors = [];
    map.on("error", ({ error }) => errors.push(error.message));
    const first = map.queryRenderedFeatures();
    await map.once("idle");
    const all = map.queryRenderedFeatures();
    // A corner of an area is at its edge, so look there.
    const [corner] = all[0].geometry.coordinates.flat(all[0].geometry.type === "Polygon" ? 1 : 2);
    const at = map.project(corner);
    const back = map.unproject([at.x, at.y]);
    const near = [[at.x - 1, at.y - 1], { x: at.x + 1, y: at.y + 1 }];
    const counts = [map.queryRenderedFeatures(near).length > 0, map.queryRenderedFeatures(near, { layers: [] }).length,
      map.queryRenderedFeatures({ filter: ["==", "kind", "nothing"] }).length, map.queryRenderedFeatures({ x: -900, y: -900 }).length];
    // With all of it hidden, the source still has it.
    map.setFilter("land", ["==", "kind", "nothing"]);
    await map.once("idle");
    const inside = map.querySourceFeatures("map", { sourceLayer: "land" });
    counts.push(map.queryRenderedFeatures().length, inside.length >= all.length, inside[0].layer === undefined && Object.keys(inside[0].properties).length > 0,
      map.querySourceFeatures("map", { sourceLayer: "land", filter: ["==", "kind", "nothing"] }).length, map.querySourceFeatures("map").length, map.querySourceFeatures("no").length);
    const middle = map.unproject({ x: 128, y: 128 });
    map.queryRenderedFeatures({ layers: ["sea"] });
    map.remove();
    return { early, first: first.length, all: all.length, one: all[0], corner, back: back.toArray(), counts, middle: middle.toArray(), errors };
  });
  assert.deepEqual(seen.early, []);
  assert.ok(seen.first > 0 && seen.first === seen.all, `${seen.first}, then ${seen.all}`);
  assert.equal(seen.one.layer.id, "land");
  assert.equal(seen.one.source, "map");
  assert.equal(seen.one.sourceLayer, "land");
  assert.ok(Object.keys(seen.one.properties).length > 0, "it has properties");
  const close = (a, b) => a.forEach((n, i) => assert.ok(Math.abs(n - b[i]) < 1e-6, `${a} is not ${b}`));
  close(seen.back, seen.corner);
  close(seen.middle, [-61.875, 27.7]);
  assert.deepEqual(seen.counts, [true, 0, 0, 0, 0, true, true, 0, 0, 0]);
  assert.deepEqual(seen.errors, ['queryRenderedFeatures: layer "sea" is not in the style']);
});
