import assert from "node:assert/strict";
import { after, test } from "node:test";
import { openBrowser } from "../tests/browser/open_browser.js";

const browser = await openBrowser();
after(() => browser.close());

async function ask({ Map }) {
  const container = document.body.appendChild(document.createElement("div"));
  container.style.cssText = "width: 200px; height: 200px";
  const features = [-6, 0, 6].map((lon, n) => ({ type: "Feature", id: n + 1, properties: { n }, geometry: { type: "Point", coordinates: [lon, 0] } }));
  const map = new Map({
    container, center: [0, 0], zoom: 0, attributionControl: false,
    style: {
      version: 8,
      sources: { all: { type: "geojson", cluster: true, clusterMaxZoom: 6, clusterProperties: { sum: ["+", ["get", "n"]] }, data: { type: "FeatureCollection", features } } },
      layers: [{ id: "dots", type: "circle", source: "all", paint: { "circle-radius": ["case", ["has", "point_count"], 20, 5] } }],
    },
  });
  const errors = [];
  map.on("error", ({ error }) => errors.push(error.message));
  await map.once("idle");
  const source = map.getSource("all");
  const found = () => map.queryRenderedFeatures([100, 100]).map((f) => f.properties);
  const [cluster] = found();
  const id = cluster.cluster_id;
  const zoom = await source.getClusterExpansionZoom(id);
  const children = await source.getClusterChildren(id);
  const leaves = await new Promise((done) => source.getClusterLeaves(id, 2, 1, (error, list) => done(list)));
  const wrong = await source.getClusterChildren(1).catch((error) => error.message);
  const options = source.getClusterOptions();
  source.setClusterOptions({ cluster: false });
  await map.once("idle");
  const apart = found();
  map.remove();
  return { cluster, zoom, children: children.length, leaves, wrong, options, apart, errors };
}

test("points join into clusters, which know what is in them", async () => {
  const seen = await browser.run(ask);
  assert.deepEqual(seen.errors, []);
  const { cluster_id, ...rest } = seen.cluster;
  assert.deepEqual(rest, { sum: 3, cluster: true, point_count: 3, point_count_abbreviated: 3 });
  assert.ok(seen.zoom > 0 && seen.zoom <= 7);
  assert.ok(seen.children > 1);
  assert.deepEqual(seen.leaves.map((f) => f.type), ["Feature", "Feature"]);
  assert.ok(seen.leaves.every((f) => f.id === f.properties.n + 1 && Math.abs(f.geometry.coordinates[0] - 6 * f.properties.n + 6) < 1e-9));
  assert.equal(seen.wrong, 'source "all" has no cluster 1');
  assert.deepEqual(seen.options, { cluster: true, clusterMaxZoom: 6, clusterRadius: 50 });
  assert.deepEqual(seen.apart, [{ n: 1 }]);
});
