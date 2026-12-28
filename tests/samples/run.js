// Compares sample maps with MapLibre's drawing of the same tiles. `scripts/samples.sh` starts it.
// Usage: node run.js SAMPLES PIXELMATCH MAPLIBRE REPORT [TEXT]

import { readFileSync, writeFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { openBrowser } from "../browser/open_browser.js";
import { encode } from "./mvt.js";
import { ownData } from "./own_data.js";

const [samples, pixelmatch, maplibre, report, text = ""] = process.argv.slice(2);
const ALLOWED = 0.00025; // of the pixels. MapLibre allows its own tests as much.

const back = (color) => ({ id: "back", type: "background", paint: { "background-color": color } });
const fill = (name, paint, more) => ({ id: name, type: "fill", source: "sample", "source-layer": name, paint, ...more });
const maps = {
  island: { ours: "/samples/island.rhumb", tiles: "/island/{z}-{x}-{y}.mvt", minzoom: 0, maxzoom: 5 },
  streets: { ours: "/samples/streets.rhumb", tiles: "/samples/streets/{z}-{x}-{y}.mvt", minzoom: 12, maxzoom: 14 },
  streetsMvt: { ours: "/samples/streets/{z}-{x}-{y}.mvt", tiles: "/samples/streets/{z}-{x}-{y}.mvt", minzoom: 12, maxzoom: 14, file: "streets" },
  own: { ours: "/own.geojson" },
  shallow: { ours: "/own.geojson", more: { maxzoom: 4, tolerance: 2, buffer: 64 } },
};
const island = [back("#a5c9e8"), fill("land", { "fill-color": "#efe9dc" }), fill("water", { "fill-color": "#7fb0d8" }),
  fill("parks", { "fill-color": "#3a8f3a", "fill-opacity": 0.5 })];
const lined = [back("white"), fill("land", { "fill-color": "#efe9dc", "fill-outline-color": "#803010" }),
  fill("parks", { "fill-color": "green", "fill-antialias": false })];
const covered = [...island, { id: "over", type: "background", paint: { "background-color": "black", "background-opacity": 0.3 } }];
const line = (name, paint, layout, id = `${name} line`) => ({ id, type: "line", source: "sample", "source-layer": name, paint, layout });
const trails = [back("white"), line("trails", { "line-color": "#c03000", "line-width": 4 })];
const round = [back("white"), line("trails", { "line-color": "#c03000", "line-width": 14, "line-opacity": 0.5 }, { "line-cap": "round", "line-join": "round" })];
const bevel = [back("white"), line("trails", { "line-color": "#c03000", "line-width": 9 }, { "line-cap": "square", "line-join": "bevel" }),
  line("land", { "line-color": "navy", "line-width": 3, "line-gap-width": 4 })];
const roads = [back("#f8f4ec"), line("transportation", { "line-color": "#806040", "line-width": 7 }, { "line-cap": "round", "line-join": "round" }, "sides"),
  line("transportation", { "line-color": "white", "line-width": 5 }, { "line-cap": "round", "line-join": "round" }),
  line("building", { "line-color": "gray", "line-width": 1 }), line("landuse", { "line-color": "green", "line-width": 6, "line-blur": 4 })];
const thin = [back("white"), line("transportation", { "line-color": "black", "line-width": 0.5 }), line("landuse", { "line-color": "red", "line-width": 2, "line-opacity": 0.4 })];
// Layers that show only some of the features: by properties, ids and shapes, in the new way and the old, and by the zoom.
const only = (id, name, filter, color, width = 3) => ({ id, type: "line", source: "sample", "source-layer": name, filter, paint: { "line-color": color, "line-width": width } });
const chosen = [back("white"), fill("land", { "fill-color": "#efe9dc" }, { filter: ["==", ["get", "kind"], "island"] }),
  fill("parks", { "fill-color": "#a8d0a0" }, { filter: ["==", "open", true] }),
  only("hard", "trails", [">=", "level", 3], "black"), only("easy", "trails", ["all", ["<", ["get", "level"], 3], ["!", ["get", "bikes"]]], "red"),
  only("spanish", "land", ["==", ["get", "name:es"], "Isla del Rumbo"], "purple"),
  only("first", "water", ["any", ["==", "$id", 1], ["in", "$type", "LineString"]], "blue"),
  only("long", "trails", ["case", [">=", ["zoom"], 6], [">", ["get", "km"], 380], ["<", ["get", "km"], 360]], "orange", 6)];
const kinds = [back("#f8f4ec"), only("small", "transportation", ["!in", "class", "primary", "secondary", "motorway"], "gray", 1),
  only("large", "transportation", ["match", ["get", "class"], ["primary", "secondary", "motorway"], true, false], "#c04000", 4)];
// Features of one layer that look different, also with the zoom, and by their ids. Two layers share the lines.
const kind = (...given) => ["match", ["get", "class"], ...given];
const wide = (far, close) => ["interpolate", ["exponential", 1.5], ["zoom"], 12, kind(["primary", "secondary", "motorway"], far, 1), 17, kind(["primary", "secondary", "motorway"], close, 3)];
const classes = [back("#f8f4ec"), fill("landuse", { "fill-color": kind("residential", "#e8e0d0", "park", "#b0d8a0", "#d0c8e0"), "fill-outline-color": kind("residential", "red", "navy") }),
  fill("building", { "fill-color": ["case", ["==", ["%", ["to-number", ["id"], 1], 2], 0], "#c0b0a0", "#806050"], "fill-opacity": ["interpolate", ["linear"], ["zoom"], 13, 0.4, 15, 1] }),
  line("transportation", { "line-color": "#604020", "line-width": wide(5, 30) }, { "line-join": "round" }, "sides"),
  line("transportation", { "line-color": kind("primary", "#ffc040", "secondary", "#ffe080", "white"), "line-width": wide(3, 24), "line-opacity": kind("path", 0.5, 1) }, { "line-join": "round" })];
const differing = [back("white"), fill("land", { "fill-color": { property: "kind", type: "categorical", stops: [["island", "#efe9dc"]], default: "#c0a0e0" } }),
  line("trails", { "line-color": ["interpolate", ["linear"], ["get", "level"], 1, "green", 4, "red"], "line-width": ["get", "level"],
    "line-gap-width": ["case", ["get", "bikes"], 4, 0], "line-blur": ["case", ["get", "bikes"], 0, 2] }, { "line-cap": "round", "line-join": "round" })];
// Colors in the newer ways of CSS, and going from one to another through them.
const newer = [back("oklch(0.97 0.02 90)"), fill("landuse", { "fill-color": ["interpolate-oklab", ["linear"], ["zoom"], 12, "color(display-p3 0.9 0.8 0.5)", 15, "oklab(0.6 -0.1 0.1)"] }),
  fill("building", { "fill-color": ["interpolate-hcl", ["linear"], ["zoom"], 12, "red", 15, "blue"], "fill-opacity": 0.6 }),
  line("transportation", { "line-color": { colorSpace: "lab", stops: [[12, "navy"], [15, "orange"]] }, "line-width": 3 })];
// Dashes: flat, round and dots, that change with the zoom, and with widths that differ. Only for lines that are shorter than two
// tiles, because MapLibre starts the dashes again there, and we do not. Outlines of areas start at another point in our files.
const dashes = (paint, layout) => [back("#f8f4ec"), line("transportation", paint, layout)];
const flat = dashes({ "line-color": "navy", "line-width": 4, "line-dasharray": [2, 1, 0.5, 1] });
const dots = dashes({ "line-color": "#c03000", "line-width": ["interpolate", ["linear"], ["zoom"], 12, 3, 15, 9], "line-dasharray": [0, 2] }, { "line-cap": "round", "line-join": "round" });
const odd = dashes({ "line-color": "teal", "line-width": 3, "line-gap-width": 3, "line-dasharray": ["step", ["zoom"], ["literal", [3, 1, 1]], 13, ["literal", [1, 1]]] }, { "line-cap": "square" });
const dashedKinds = dashes({ "line-color": kind("primary", "red", "secondary", "orange", "gray"), "line-width": wide(6, 40), "line-dasharray": [2, 1] }, { "line-cap": "round" });
// Circles: plain, clear with an edge, soft, and with looks that differ. Those of lines are at each of their points.
const spots = (name, paint, id = `${name} circles`) => ({ id, type: "circle", source: "sample", "source-layer": name, paint });
const circles = [back("white"), fill("land", { "fill-color": "#efe9dc" }), spots("places", { "circle-color": "red", "circle-radius": 9 }),
  spots("trails", { "circle-color": "navy", "circle-radius": 2.5, "circle-opacity": 0.6 })];
const rings = [back("white"), spots("places", { "circle-color": "yellow", "circle-opacity": 0.4, "circle-radius": ["interpolate", ["linear"], ["zoom"], 0, 6, 4, 30], "circle-stroke-width": 4, "circle-stroke-color": "teal", "circle-stroke-opacity": 0.7 }),
  spots("places", { "circle-radius": 14, "circle-blur": 1 }, "soft")];
const kindsOfPlaces = [back("white"), spots("places", { "circle-color": ["match", ["get", "kind"], "town", "red", "blue"], "circle-stroke-color": "black", "circle-stroke-width": ["case", ["==", ["get", "kind"], "town"], 3, 0],
  "circle-radius": ["interpolate", ["linear"], ["zoom"], 0, 4, 4, ["interpolate", ["linear"], ["get", "people"], 0, 4, 1000, 40]], "circle-opacity": 0.5 })];
const pointsOfStreets = [back("#f8f4ec"), spots("poi", { "circle-color": "purple" }), spots("housenumber", { "circle-radius": 2 }), spots("transportation", { "circle-color": "green", "circle-radius": 1.5 })];
// GeoJSON: lines, the outlines of areas, and points, chosen and drawn by their properties. MapLibre also draws a line through a
// list of points, and we do not.
const own = (type, paint, more) => ({ id: type + JSON.stringify(paint), type, source: "sample", paint, ...more });
const drawn = [back("white"), own("line", { "line-color": ["match", ["geometry-type"], "Polygon", "green", "navy"], "line-width": ["get", "level"] }, { filter: ["!=", ["geometry-type"], "Point"], layout: { "line-join": "round", "line-cap": "round" } }),
  own("circle", { "circle-color": ["case", ["==", ["id"], 7], "red", "orange"], "circle-radius": ["*", 2, ["get", "level"]] }, { filter: ["==", ["geometry-type"], "Point"] })];
const filled = [back("white"), own("fill", { "fill-color": ["match", ["get", "level"], 1, "#a0d8a0", "#e0b070"], "fill-opacity": 0.7, "fill-outline-color": "navy" }, { filter: ["==", ["geometry-type"], "Polygon"] })];
const dotted = [back("white"), own("circle", { "circle-color": "purple", "circle-radius": 1 })];
// Everything here changes with the zoom, in the new way and the old.
const zoomed = [back(["interpolate", ["linear"], ["zoom"], 12, "#f8f4ec", 14, "#c0d8ff"]),
  fill("landuse", { "fill-color": { stops: [[12, "#e0d8c0"], [15, "#806020"]] }, "fill-opacity": ["interpolate", ["linear"], ["zoom"], 12, 1, 16, 0.3] }),
  line("transportation", { "line-color": ["step", ["zoom"], "navy", 13, "maroon"], "line-width": { base: 1.5, stops: [[12, 1], [17, 20]] },
    "line-gap-width": ["interpolate", ["exponential", 2], ["zoom"], 12, 0, 16, 8] })];
const streets = [back("#f8f4ec"), fill("landuse", { "fill-color": "#e0d8c0" }), fill("park", { "fill-color": "#b9dca8" }),
  fill("building", { "fill-color": "#c0b0a0", "fill-outline-color": "#705040" })];

const cases = [
  { name: "island, whole world", map: "island", zoom: 0, layers: island },
  { name: "island, copies of the world", map: "island", zoom: 0.5, width: 900, layers: island, center: [170, 0] },
  { name: "island, between zooms", map: "island", zoom: 2.6, layers: island },
  { name: "island, last zoom", map: "island", zoom: 5, layers: island },
  { name: "island, closer than the last zoom", map: "island", zoom: 7.3, layers: island, center: [-72.3, 34.7] },
  { name: "island, sharp screen", map: "island", zoom: 3, pixelRatio: 2, layers: island },
  { name: "island, outlines", map: "island", zoom: 3.2, layers: lined },
  { name: "island, a background on top", map: "island", zoom: 2, layers: covered },
  { name: "trails, whole world", map: "island", zoom: 0, layers: trails },
  { name: "trails, between zooms", map: "island", zoom: 2.6, layers: trails },
  { name: "trails, wide and round", map: "island", zoom: 3.3, layers: round },
  { name: "trails, square ends and a gap", map: "island", zoom: 2, layers: bevel },
  { name: "trails, sharp screen", map: "island", zoom: 2, pixelRatio: 2, layers: round },
  { name: "roads, first zoom", map: "streets", zoom: 12, layers: roads },
  { name: "roads, between zooms", map: "streets", zoom: 13.4, layers: roads },
  { name: "roads, close", map: "streets", zoom: 16.5, layers: roads },
  { name: "roads, thin", map: "streets", zoom: 14, layers: thin },
  { name: "changing with the zoom, far", map: "streets", zoom: 12.6, layers: zoomed },
  { name: "changing with the zoom, close", map: "streets", zoom: 15.3, layers: zoomed },
  { name: "chosen by a filter", map: "island", zoom: 2.4, layers: chosen },
  { name: "chosen by a filter, closer than the last zoom", map: "island", zoom: 6.3, layers: chosen, center: [-65, 30] },
  { name: "roads chosen by their class", map: "streets", zoom: 13.4, layers: kinds },
  { name: "features that differ", map: "island", zoom: 2.4, layers: differing },
  { name: "features that differ, sharp screen", map: "island", zoom: 3, pixelRatio: 2, layers: differing },
  { name: "roads by their class, far", map: "streets", zoom: 12.6, layers: classes },
  { name: "roads by their class, between zooms", map: "streets", zoom: 13.7, layers: classes },
  { name: "roads by their class, close", map: "streets", zoom: 16.5, layers: classes },
  { name: "newer colors", map: "streets", zoom: 13.4, layers: newer },
  { name: "dashes, a whole zoom", map: "streets", zoom: 14, layers: flat },
  { name: "dashes, between zooms", map: "streets", zoom: 13.6, layers: flat },
  { name: "dashes, dots", map: "streets", zoom: 13.6, layers: dots },
  { name: "dashes, dots on a sharp screen", map: "streets", zoom: 14, pixelRatio: 2, layers: dots },
  { name: "dashes, an odd count and a gap", map: "streets", zoom: 12.5, layers: odd },
  { name: "dashes, others from the next zoom on", map: "streets", zoom: 13.2, layers: odd },
  { name: "dashes that differ", map: "streets", zoom: 13.4, layers: dashedKinds },
  { name: "circles", map: "island", zoom: 2.3, layers: circles },
  { name: "circles, whole world", map: "island", zoom: 0, layers: circles },
  { name: "circles with an edge", map: "island", zoom: 2.3, layers: rings },
  { name: "circles with an edge, sharp screen", map: "island", zoom: 1.5, pixelRatio: 2, layers: rings },
  { name: "circles that differ", map: "island", zoom: 2.6, layers: kindsOfPlaces },
  { name: "circles in streets", map: "streets", zoom: 14, layers: pointsOfStreets },
  { name: "circles in streets, close", map: "streets", zoom: 16.4, layers: pointsOfStreets },
  { name: "GeoJSON, whole world", map: "own", zoom: 0, layers: drawn },
  { name: "GeoJSON, between zooms", map: "own", zoom: 2.6, center: [10, 20], layers: drawn },
  { name: "GeoJSON, over the edge of the world", map: "own", zoom: 2.3, center: [180, 0], layers: drawn },
  { name: "GeoJSON, close", map: "own", zoom: 7.4, center: [38.5, 10], layers: drawn },
  { name: "GeoJSON, closer than its last zoom", map: "shallow", zoom: 6.5, center: [38.5, 10], layers: drawn },
  { name: "GeoJSON, areas, whole world", map: "own", zoom: 0, layers: filled },
  { name: "GeoJSON, areas, over the edge of the world", map: "own", zoom: 2.3, center: [180, 0], layers: filled },
  { name: "GeoJSON, areas, between zooms", map: "own", zoom: 3.4, center: [20, 10], layers: filled },
  { name: "GeoJSON, areas, closer than the last zoom", map: "shallow", zoom: 6.5, center: [38.5, 10], layers: filled },
  { name: "GeoJSON, which points are left", map: "own", zoom: 3, center: [20, 20], layers: dotted },
  { name: "streets, first zoom", map: "streets", zoom: 12, layers: streets },
  { name: "streets, between zooms", map: "streets", zoom: 13.4, layers: streets },
  { name: "streets, last zoom", map: "streets", zoom: 14, layers: streets },
  { name: "streets, close", map: "streets", zoom: 16.5, layers: streets },
  { name: "streets as vector tiles", map: "streetsMvt", zoom: 13.4, layers: classes },
];

/** Where a map file says that its middle is. */
function center(file) {
  const start = readFileSync(file).subarray(0, 4096).toString("latin1");
  const [, lon, lat] = /"center":\[([-\d.]+),([-\d.]+)/.exec(start) ?? [];
  if (lon === undefined) throw new Error(`${file} does not say where its center is`);
  return [Number(lon), Number(lat)];
}

const tiles = JSON.parse(readFileSync(join(samples, "island.json"), "utf8"));
const files = { "/own.geojson": ownData, ...Object.fromEntries(Object.entries(tiles).map(([place, layers]) => [`/island/${place}.mvt`, encode(layers)])) };
const folders = {
  "/compat/": fileURLToPath(new URL("../compat/", import.meta.url)),
  "/draw/": fileURLToPath(new URL(".", import.meta.url)),
  "/samples/": resolve(samples),
  "/pixelmatch/": resolve(pixelmatch),
  "/library/": resolve(maplibre),
};

const asked = cases.filter(({ name }) => name.includes(text));
const results = [];

async function compare({ name, map, ...test }, browser) {
  const { ours, tiles, minzoom, maxzoom, more, file } = maps[map];
  const geojson = !tiles && { type: "geojson", data: ours, ...more };
  const theirs = geojson || { type: "vector", tiles: [tiles], minzoom, maxzoom };
  try {
    return await browser.run(async (_, given) => (await import("/draw/draw.js")).draw(given), {
      width: 512, height: 512, center: geojson ? [0, 0] : center(join(samples, `${file ?? map}.rhumb`)), ...test,
      ours: ours.endsWith(".rhumb") || geojson ? (geojson || { type: "vector", url: ours }) : theirs, theirs,
    });
  } catch (error) {
    return { part: 1, trouble: error.message, pictures: [] };
  }
}

async function work() {
  const browser = await openBrowser({ files, folders });
  while (results.length < asked.length) {
    const i = results.push(undefined) - 1;
    results[i] = await compare(asked[i], browser);
  }
  await browser.close();
}

// Each browser draws with several threads, so a few of them already keep a computer busy.
await Promise.all(Array.from({ length: Math.min(4, Math.ceil(availableParallelism() / 4)) }, work));

let failed = asked.length === 0;
const rows = asked.map(({ name }, i) => {
  const result = results[i];
  // A picture of only the background would mean that the test looks at the wrong place.
  const good = result.part <= ALLOWED && result.colors > 2;
  if (!good) failed = true;
  const said = result.trouble ?? `${(100 * result.part).toFixed(3)}% of the pixels look different, ${result.colors} colors, at most ${result.most} of 255 apart`;
  console.log(`${good ? "ok  " : "FAIL"} ${name}: ${said}`);
  return `<h2>${name}</h2><p>${said.replaceAll("<", "&lt;")}</p>${result.pictures.map((src) => `<img src="${src}" alt="">`).join("")}`;
});
writeFileSync(report, `<!doctype html><meta charset="utf-8"><title>Sample maps</title>
<style>body { font: 16px sans-serif } img { border: 1px solid #999; margin-right: 8px }</style>
<p>For each map: MapLibre's picture, ours, and where they differ.</p>
${rows.join("\n")}
`);
process.exitCode = failed ? 1 : 0;
