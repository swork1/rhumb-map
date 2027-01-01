import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, test } from "node:test";
import { openBrowser } from "../tests/browser/open_browser.js";

// `scripts/setup-samples.sh` puts them there.
const [, commit] = /RHUMB_TILE_COMMIT=(\w+)/.exec(readFileSync(new URL("../scripts/pins.sh", import.meta.url), "utf8"));
const island = readFileSync(new URL(`../.cache/samples/${commit}/island.rhumb`, import.meta.url));
const ROAD = Buffer.from("Ghp4AgoFcm9hZHMSDBgCIggJAIAgCoBAACiAIA==", "base64");
const browser = await openBrowser({ files: { "/island.rhumb": island, "/road.mvt": ROAD } });
after(() => browser.close());

test("a page's protocol answers styles, TileJSON, tiles, GeoJSON and map files", async () => {
  const got = await browser.run(async ({ Map, addProtocol, removeProtocol }) => {
    const seen = [];
    const style = {
      version: 8,
      sources: {
        map: { type: "vector", url: "test://map.rhumb" },
        geo: { type: "geojson", data: "test://data.json" },
      },
      layers: [
        { id: "land", type: "fill", source: "map", "source-layer": "land" },
        { id: "dots", type: "circle", source: "geo" },
      ],
    };
    addProtocol("test", async (request, control) => {
      seen.push([request.url, request.type, request.headers?.Range ?? request.headers?.["x-from-transform"] ?? null, control instanceof AbortController]);
      if (request.url === "test://style.json") return { data: style, cacheControl: "max-age=60" };
      if (request.url === "test://map.rhumb") {
        const whole = new Uint8Array(await (await fetch("/island.rhumb")).arrayBuffer());
        const range = request.headers?.Range;
        if (!range) return { data: whole };
        const [, start, end] = /bytes=(\d+)-(\d+)/.exec(range);
        return { data: whole.slice(Number(start), Number(end) + 1) };
      }
      if (request.url === "test://tiles.json") {
        return { data: { tiles: ["test://tiles/{z}/{x}/{y}.mvt"], minzoom: 0, maxzoom: 0 } };
      }
      if (request.url === "test://data.json") {
        return { data: { type: "FeatureCollection", features: [{ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: [-61.875, 27.7] } }] } };
      }
      if (request.url.startsWith("test://tiles/")) return { data: await (await fetch("/road.mvt")).arrayBuffer() };
      throw new Error(`nothing at ${request.url}`);
    });
    const make = (center, zoom, styleOrUrl) => {
      const container = document.body.appendChild(document.createElement("div"));
      container.style.cssText = "width: 256px; height: 256px";
      return new Map({
        container, center, zoom, preserveDrawingBuffer: true,
        transformRequest: (url, kind) => url.startsWith("test://") ? { url, headers: { "x-from-transform": "yes" } } : undefined,
      });
    };
    const errors = [];
    const map = make([-61.875, 27.7], 2);
    map.on("error", ({ error }) => errors.push(error.message));
    map.setStyle("test://style.json");
    await map.once("idle");
    const land = map.queryRenderedFeatures({ layers: ["land"] }).length;
    const dots = map.queryRenderedFeatures({ layers: ["dots"] }).length;
    map.remove();
    const tiles = make([0, 0], 0);
    tiles.on("error", ({ error }) => errors.push(error.message));
    tiles.setStyle({ version: 8, sources: { tiles: { type: "vector", url: "test://tiles.json" } },
      layers: [{ id: "roads", type: "line", source: "tiles", "source-layer": "roads", paint: { "line-width": 20 } }] });
    await tiles.once("idle");
    const roads = tiles.queryRenderedFeatures({ layers: ["roads"] }).length;
    tiles.remove();
    removeProtocol("test");
    return { errors, land, dots, roads, seen, header: seen.some(([, , h]) => h === "yes"), own: seen.every(([, , , one]) => one) };
  });
  assert.deepEqual(got.errors, []);
  assert.ok(got.land > 0, "the map file draws");
  assert.ok(got.dots > 0, "the GeoJSON draws");
  assert.ok(got.roads > 0, "the tile draws");
  assert.ok(got.seen.some(([url, type]) => url === "test://style.json" && type === "json"));
  assert.ok(got.seen.some(([url, type]) => url === "test://tiles.json" && type === "json"));
  assert.ok(got.seen.some(([url, type]) => url.startsWith("test://map.rhumb") && type === "arrayBuffer"));
  assert.ok(got.seen.some(([url, type]) => url.startsWith("test://tiles/") && type === "arrayBuffer"));
  assert.ok(got.own);
  assert.ok(got.header);
});

test("a protocol that answers a whole file for a part still works", async () => {
  const got = await browser.run(async ({ Map, addProtocol, removeProtocol }) => {
    addProtocol("test", async (request) => {
      if (request.url.startsWith("test://map.rhumb")) return { data: await (await fetch("/island.rhumb")).arrayBuffer() };
      throw new Error("unexpected");
    });
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 256px; height: 256px";
    const map = new Map({
      container, style: { version: 8, sources: { map: { type: "vector", url: "test://map.rhumb" } },
        layers: [{ id: "land", type: "fill", source: "map", "source-layer": "land" }] },
      center: { lng: -61.875, lat: 27.7 }, zoom: 2, preserveDrawingBuffer: true,
    });
    const errors = [];
    map.on("error", ({ error }) => errors.push(error.message));
    await map.once("idle");
    const land = map.queryRenderedFeatures({ layers: ["land"] }).length;
    map.remove();
    removeProtocol("test");
    return { errors, land };
  });
  assert.deepEqual(got.errors, []);
  assert.ok(got.land > 0);
});

test("removeProtocol makes downloads fail, and a removed map aborts its protocol downloads", async () => {
  const got = await browser.run(async ({ Map, addProtocol, removeProtocol }) => {
    let started;
    const first = new Promise((resolve) => { started = resolve; });
    let starts = 0, aborts = 0;
    addProtocol("test", (request, control) => {
      if (starts++ === 0) started();
      return new Promise((resolve, reject) => {
        control.signal.addEventListener("abort", () => { aborts++; reject(new Error("aborted")); });
      });
    });
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 128px; height: 128px";
    const made = () => new Map({
      container,
      style: { version: 8, sources: { t: { type: "raster", tiles: ["test://tiles/{z}/{x}/{y}.png"], maxzoom: 0 } },
        layers: [{ id: "r", type: "raster", source: "t" }] },
    });
    const map = made();
    await first;
    map.remove();
    await new Promise((resolve) => setTimeout(resolve, 20));
    removeProtocol("test");
    const errors = [];
    const later = made();
    later.on("error", ({ error }) => errors.push(error.message));
    await later.once("idle");
    later.remove();
    return { starts, aborts, errors };
  });
  assert.ok(got.starts > 0 && got.aborts === got.starts, `${got.aborts} of ${got.starts} were aborted`);
  assert.ok(got.errors.length > 0, "downloads without the protocol fail");
});
