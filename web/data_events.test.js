import assert from "node:assert/strict";
import { after, test } from "node:test";
import { openBrowser } from "../tests/browser/open_browser.js";

const cross = { type: "MultiLineString", coordinates: [[[-90, 0], [90, 0]], [[0, -60], [0, 60]]] };
const browser = await openBrowser({ files: { "/cross.geojson": JSON.stringify(cross) } });
after(() => browser.close());

const style = { version: 8, sources: { own: { type: "geojson", data: "/cross.geojson" } }, layers: [{ id: "a", type: "line", source: "own" }] };

/** Runs in the page: makes a map, and tells what it heard until the map was done, and after each call. */
async function hear({ Map }, { style, calls = [] }) {
  const container = document.body.appendChild(document.createElement("div"));
  container.style.cssText = "width: 100px; height: 100px";
  const map = new Map({ container });
  const all = [];
  let heard = [];
  let generic = 0;
  for (const type of ["style.load", "styledata", "styledataloading", "sourcedata", "sourcedataloading"]) {
    map.on(type, (event) => heard.push([type, event.sourceId, event.sourceDataType, event.isSourceLoaded].filter((part) => part !== undefined).join(" ")));
  }
  for (const type of ["data", "dataloading"]) map.on(type, ({ dataType }) => { generic += dataType ? 1 : 0; });
  const loaded = [];
  for (const [name, ...given] of [["setStyle", style], ...calls]) {
    map[name](...given);
    if (name !== "setStyle") loaded.push(map.isSourceLoaded("own"));
    await map.once("idle");
    loaded.push(map.isSourceLoaded("own") && map.areTilesLoaded());
    all.push(heard);
    heard = [];
  }
  const count = generic;
  const problems = [];
  map.on("error", ({ error }) => problems.push(error.message));
  map.isSourceLoaded("none");
  map.remove();
  return { all, loaded, count, problems };
}

test("a page hears when the style and its data come", async () => {
  const { all, loaded, count, problems } = await browser.run(hear, { style });
  assert.deepEqual(all, [["styledataloading", "styledata", "sourcedataloading own false", "style.load", "sourcedataloading own false",
    "sourcedata own false", "sourcedata own metadata true", "sourcedata own content true", "sourcedata own idle true"]]);
  assert.deepEqual(loaded, [true]);
  assert.equal(count, 8);
  assert.deepEqual(problems, ['isSourceLoaded: there is no source "none"']);
});

test("and when they change", async () => {
  const point = { type: "Point", coordinates: [0, 0] };
  const calls = [["addSource", "more", { type: "geojson", data: point }], ["addLayer", { id: "b", type: "circle", source: "more" }], ["setPaintProperty", "b", "circle-color", "red"],
    ["setFeatureState", { source: "more", id: 1 }, { a: 1 }]];
  const { all } = await browser.run(hear, { style, calls });
  const ends = ["sourcedata more metadata true", "sourcedata more content true", "sourcedata more idle true"];
  assert.deepEqual(all.slice(1), [["sourcedataloading more false", "styledata", ...ends], ["styledata"], ["styledata"], []]);
});

test("new data is not loaded before it is drawn", async () => {
  const seen = await browser.run(async ({ Map }, style) => {
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 100px; height: 100px";
    const map = new Map({ container, style });
    await map.once("idle");
    const heard = [];
    map.on("sourcedata", ({ sourceDataType, isSourceLoaded, source }) => heard.push(`${sourceDataType} ${isSourceLoaded} ${source.type}`));
    const before = map.isSourceLoaded("own");
    map.getSource("own").setData({ type: "Point", coordinates: [1, 1] });
    const between = map.isSourceLoaded("own");
    await map.once("idle");
    const after = map.isSourceLoaded("own");
    map.remove();
    return { before, between, after, heard };
  }, style);
  assert.deepEqual(seen, { before: true, between: false, after: true, heard: ["metadata true geojson", "content true geojson", "idle true geojson"] });
});
