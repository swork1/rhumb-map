import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";
import { after, test } from "node:test";
import { openBrowser } from "../tests/browser/open_browser.js";

const sampleRoot = join(process.cwd(), ".cache", "samples");
const commit = readdirSync(sampleRoot).find((name) => /^[0-9a-f]{7,}$/.test(name));
assert.ok(commit, "sample maps must be downloaded first");
const streetsDir = join(sampleRoot, commit, "streets");
const rhumbPath = join(sampleRoot, commit, "streets.rhumb");
const start = readFileSync(rhumbPath).subarray(0, 4096).toString("latin1");
const [, lon, lat] = /"center":\[([-\d.]+),([-\d.]+)/.exec(start);
const CENTER = [Number(lon), Number(lat)];

const files = {
  "/streets/tiles.json": JSON.stringify({ tiles: ["{z}-{x}-{y}.mvt"], minzoom: 12, maxzoom: 14, attribution: "Streets" }),
  "/bad.json": "{not json",
  "/corrupt/12-801-1571.mvt": new Uint8Array([0xff, 0xff, 0xff, 0xff]),
};
for (const name of readdirSync(streetsDir)) {
  files[`/streets/${name}`] = readFileSync(join(streetsDir, name));
}

const browser = await openBrowser({ files });
after(() => browser.close());

test("draws real streets MVT tiles via TileJSON with fill, line, circle, symbol, query, and credits", async () => {
  const seen = await browser.run(async ({ Map }, center) => {
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 256px; height: 256px";
    const errors = [];
    const map = new Map({
      container, interactive: false, attributionControl: false, preserveDrawingBuffer: true, fadeDuration: 0,
      center, zoom: 13.4,
      style: {
        version: 8,
        sources: { s: { type: "vector", url: "/streets/tiles.json" } },
        layers: [
          { id: "bg", type: "background", paint: { "background-color": "#f8f4ec" } },
          { id: "landuse", type: "fill", source: "s", "source-layer": "landuse", paint: { "fill-color": "#e0d8c0" } },
          { id: "building", type: "fill", source: "s", "source-layer": "building", paint: { "fill-color": "#b09080" } },
          { id: "roads", type: "line", source: "s", "source-layer": "transportation", paint: { "line-color": "#404040", "line-width": 2 } },
          { id: "poi", type: "circle", source: "s", "source-layer": "poi", paint: { "circle-color": "purple", "circle-radius": 3 } },
          { id: "labels", type: "symbol", source: "s", "source-layer": "transportation_name", layout: { "text-field": ["get", "name"] } },
        ],
      },
    });
    map.on("error", ({ error }) => errors.push(error.message));
    await map.once("idle");
    const gl = map.getCanvas().getContext("webgl2");
    const px = new Uint8Array(256 * 256 * 4);
    gl.readPixels(0, 0, 256, 256, gl.RGBA, gl.UNSIGNED_BYTE, px);
    const colors = new Set(new Uint32Array(px.buffer)).size;
    const features = map.queryRenderedFeatures({ layers: ["building", "roads", "poi"] });
    const credits = map.getCredits();
    // Also what no layer draws.
    const water = map.querySourceFeatures("s", { sourceLayer: "water" }).length + map.querySourceFeatures("s", { sourceLayer: "transportation" }).length;

    // Runtime addSource, removeSource, and setStyle.
    map.addSource("extra", { type: "vector", tiles: ["/streets/{z}-{x}-{y}.mvt"], minzoom: 12, maxzoom: 14 });
    map.addLayer({ id: "extra-roads", type: "line", source: "extra", "source-layer": "transportation" });
    map.removeLayer("extra-roads");
    map.removeSource("extra");
    map.setStyle({
      version: 8,
      sources: { v: { type: "vector", tiles: ["/streets/{z}-{x}-{y}.mvt"], minzoom: 12, maxzoom: 14, attribution: "Inline" } },
      layers: [{ id: "r", type: "line", source: "v", "source-layer": "transportation", paint: { "line-color": "black", "line-width": 2 } }],
    });
    await map.once("idle");
    const inlineCredits = map.getCredits();
    map.remove();
    return { errors, colors, count: features.length, water, hasLayer: features[0]?.sourceLayer, credits, inlineCredits };
  }, CENTER);
  assert.deepEqual(seen.errors, []);
  assert.ok(seen.colors > 4, `expected rich picture, got ${seen.colors} colors`);
  assert.ok(seen.count > 0, "expected queried features");
  assert.ok(seen.water > 0);
  assert.ok(["building", "transportation", "poi"].includes(seen.hasLayer));
  assert.deepEqual(seen.credits, ["Streets"]);
  assert.deepEqual(seen.inlineCredits, ["Inline"]);
});

test("404 vector tile is silent, bad TileJSON and corrupt MVT emit one error, and all reach idle", async () => {
  const errors = await browser.run(async ({ Map }, center) => {
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 128px; height: 128px";
    const found = [];
    for (const source of [
      { type: "vector", url: "/bad.json" },
      { type: "vector", tiles: ["/missing/{z}-{x}-{y}.mvt"], minzoom: 12, maxzoom: 12 },
      { type: "vector", tiles: ["/corrupt/{z}-{x}-{y}.mvt"], minzoom: 12, maxzoom: 12 },
    ]) {
      const map = new Map({
        container, interactive: false, attributionControl: false, fadeDuration: 0, center, zoom: 12,
        style: { version: 8, sources: { s: source }, layers: [{ id: "l", type: "fill", source: "s", "source-layer": "building" }] },
      });
      map.on("error", ({ error }) => found.push(error.message));
      await map.once("idle");
      map.remove();
    }
    return found;
  }, CENTER);
  assert.equal(errors.length, 2);
  assert.match(errors[0], /\/bad\.json:/);
  assert.match(errors[1], /^tile 12\/801\/1571:/);
});

test("loads style by URL with relative sprite, glyphs, ArcGIS source, ?f=json, credit, and 404 parent fallback", async () => {
  const seenUrls = [];
  const parentTile = readFileSync(join(streetsDir, "12-801-1571.mvt"));
  const tinyPng = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
    "base64",
  );
  const style = {
    version: 8,
    sprite: "../sprites/sprite",
    glyphs: "../fonts/{fontstack}/{range}.pbf",
    sources: { arc: { type: "vector", url: "../../" } },
    layers: [
      { id: "bg", type: "background", paint: { "background-color": "#f8f4ec" } },
      { id: "building", type: "fill", source: "arc", "source-layer": "building", paint: { "fill-color": "#b09080" } },
      { id: "roads", type: "line", source: "arc", "source-layer": "transportation", paint: { "line-color": "#404040", "line-width": 2 } },
      { id: "icons", type: "symbol", source: "arc", "source-layer": "poi", layout: { "icon-image": "dot" } },
      { id: "labels", type: "symbol", source: "arc", "source-layer": "transportation_name", layout: { "text-field": ["get", "name"], "text-font": ["Test Regular"] } },
    ],
  };
  const arcServer = createServer((req, res) => {
    seenUrls.push(req.url);
    res.setHeader("access-control-allow-origin", "*");
    const url = new URL(req.url, "http://127.0.0.1");
    if (url.pathname === "/svc/VectorTileServer/resources/styles/root.json") {
      return res.setHeader("content-type", "application/json").end(JSON.stringify(style));
    }
    if (url.pathname === "/svc/VectorTileServer/") {
      if (url.searchParams.get("f") !== "json") {
        return res.setHeader("content-type", "text/html").end("<html>ArcGIS HTML</html>");
      }
      return res.setHeader("content-type", "application/json").end(JSON.stringify({
        tiles: ["tile/{z}/{y}/{x}.pbf"],
        copyrightText: "ArcGIS Test Credit",
        tileMap: "tilemap",
        tileInfo: { rows: 512, spatialReference: { wkid: 102100, latestWkid: 3857 }, lods: [{ level: 12 }, { level: 13 }] },
        fullExtent: { xmin: -20037508.342789244, ymin: -20037508.342789244, xmax: 20037508.342789244, ymax: 20037508.342789244, spatialReference: { wkid: 102100, latestWkid: 3857 } },
      }));
    }
    if (url.pathname === "/svc/VectorTileServer/resources/sprites/sprite.json") {
      return res.setHeader("content-type", "application/json").end(JSON.stringify({ dot: { x: 0, y: 0, width: 1, height: 1, pixelRatio: 1 } }));
    }
    if (url.pathname === "/svc/VectorTileServer/resources/sprites/sprite.png") {
      return res.setHeader("content-type", "image/png").end(tinyPng);
    }
    if (url.pathname.startsWith("/svc/VectorTileServer/resources/fonts/")) {
      return res.setHeader("content-type", "application/x-protobuf").end(Buffer.alloc(0));
    }
    // Serve parent tile 12/1571/801 (y before x), 404 all z=13 tiles so parent stands in.
    if (url.pathname === "/svc/VectorTileServer/tile/12/1571/801.pbf") {
      return res.setHeader("content-type", "application/x-protobuf").end(parentTile);
    }
    res.writeHead(404).end();
  });
  await new Promise((resolve) => arcServer.listen(0, "127.0.0.1", resolve));
  const styleUrl = `http://127.0.0.1:${arcServer.address().port}/svc/VectorTileServer/resources/styles/root.json`;
  try {
    const result = await browser.run(async ({ Map }, { styleUrl, center }) => {
      const container = document.body.appendChild(document.createElement("div"));
      container.style.cssText = "width: 256px; height: 256px";
      const errors = [];
      const map = new Map({
        container, interactive: false, attributionControl: false, preserveDrawingBuffer: true, fadeDuration: 0,
        center, zoom: 13.2, style: styleUrl,
      });
      map.on("error", ({ error }) => errors.push(error.message));
      await map.once("idle");
      const gl = map.getCanvas().getContext("webgl2");
      const px = new Uint8Array(256 * 256 * 4);
      gl.readPixels(0, 0, 256, 256, gl.RGBA, gl.UNSIGNED_BYTE, px);
      const colors = new Set(new Uint32Array(px.buffer)).size;
      const credits = map.getCredits();
      const resolvedUrl = map.getStyle().sources.arc.url;
      map.remove();
      return { errors, colors, credits, resolvedUrl };
    }, { styleUrl, center: CENTER });
    assert.deepEqual(result.errors, []);
    assert.ok(result.colors > 2, `expected parent tile drawn in place of 404 child, got ${result.colors} colors`);
    assert.deepEqual(result.credits, ["ArcGIS Test Credit"]);
    assert.equal(result.resolvedUrl, `http://127.0.0.1:${arcServer.address().port}/svc/VectorTileServer/`);
    assert.ok(seenUrls.includes("/svc/VectorTileServer/?f=json"), `expected ?f=json request, saw ${seenUrls.join(", ")}`);
    assert.ok(seenUrls.includes("/svc/VectorTileServer/resources/sprites/sprite.json"));
    assert.ok(seenUrls.some((u) => u.startsWith("/svc/VectorTileServer/resources/fonts/")));
    assert.ok(seenUrls.includes("/svc/VectorTileServer/tile/12/1571/801.pbf"));
    // No duplicate request for the parent tile.
    assert.equal(seenUrls.filter((u) => u === "/svc/VectorTileServer/tile/12/1571/801.pbf").length, 1);
  } finally {
    arcServer.closeAllConnections();
    arcServer.close();
  }
});

test("a page can change the addresses of all downloads", async () => {
  const seen = await browser.run(async ({ Map, supported }, center) => {
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 256px; height: 256px";
    const real = globalThis.fetch;
    const [fetched, asked, errors] = [[], {}, []];
    globalThis.fetch = (url, options) => { fetched.push([url, options.headers["x-pass"]]); return real(url, options); };
    const style = {
      version: 8, sprite: "https://nowhere.example/sprite", glyphs: "https://nowhere.example/{fontstack}/{range}.pbf",
      sources: { s: { type: "vector", url: "/hidden/tiles.json" } },
      layers: [
        { id: "roads", type: "line", source: "s", "source-layer": "transportation" },
        { id: "names", type: "symbol", source: "s", "source-layer": "transportation_name", layout: { "text-field": ["get", "name"] } },
      ],
    };
    const map = new Map({
      container, center, zoom: 13.4, attributionControl: false, accessToken: "none",
      style: "/hidden/style.json",
      transformRequest: (url, kind) => {
        (asked[kind] ??= []).push(url);
        if (kind === "Style") return { url: `data:application/json,${encodeURIComponent(JSON.stringify(style))}` };
        if (kind === "Image") return undefined;
        if (url.includes("nowhere")) return Promise.resolve({ url: "/none" });
        return { url: url.replace("/hidden/", "/streets/"), headers: { "x-pass": "yes" } };
      },
    });
    map.on("error", ({ error }) => errors.push(error.message));
    await map.once("idle");
    await map.loadImage("/none.png").catch(() => {});
    const roads = map.queryRenderedFeatures({ layers: ["roads"] }).length;
    const tiles = fetched.filter(([url]) => url.endsWith(".mvt"));
    globalThis.fetch = real;
    map.remove();
    return { supported: supported(), kinds: Object.keys(asked).sort(), roads, tiles: tiles.length > 0 && tiles.every(([url, pass]) => url.startsWith("/streets/") && pass === "yes"),
      away: fetched.some(([url]) => url.startsWith("https://nowhere")), tile: asked.Tile[0].startsWith("/hidden/"), image: asked.Image };
  }, CENTER);
  assert.ok(seen.roads > 0);
  delete seen.roads;
  assert.deepEqual(seen, { supported: true, kinds: ["Glyphs", "Image", "Source", "SpriteImage", "SpriteJSON", "Style", "Tile"], tiles: true, away: false, tile: true, image: ["/none.png"] });
});
