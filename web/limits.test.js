import assert from "node:assert/strict";
import { after, test } from "node:test";
import { openBrowser } from "../tests/browser/open_browser.js";

const browser = await openBrowser();
after(() => browser.close());

/** Runs in the page: makes a map, does what `does` says, and tells the edges of what can be seen after each step. */
async function use({ Map }, { options, does }) {
  const container = document.body.appendChild(document.createElement("div"));
  container.style.cssText = "width: 400px; height: 300px";
  const style = { version: 8, sources: {}, layers: [{ id: "back", type: "background" }] };
  const map = new Map({ container, style, center: [100, 60], zoom: 5, ...options });
  await map.once("idle");
  const heard = [];
  for (const type of ["movestart", "zoomstart", "moveend"]) map.on(type, () => heard.push(type));
  const look = () => [...map.getBounds().toArray().flat(), map.getZoom()].map((n) => Math.round(n * 1e6) / 1e6);
  const seen = [look()];
  for (const [name, ...given] of does) {
    map[name](...given);
    seen.push(look());
  }
  const area = map.getMaxBounds();
  const last = { seen, heard, area: area && area.toArray(), copies: map.getRenderWorldCopies() };
  map.remove();
  return last;
}

test("a map stays inside its maxBounds until they are taken away", async () => {
  const area = [[0, 10], [40, 40]];
  const { seen, heard, area: after } = await browser.run(use, { options: { maxBounds: area }, does: [
    ["jumpTo", { center: [-90, -60] }], ["setZoom", 0], ["setMaxBounds", null], ["jumpTo", { center: [-90, 0], zoom: 5 }],
    ["setMaxBounds", [0, 10, 40, 40]], ["setMaxBounds", area]] });
  assert.deepEqual(seen[0].slice(2, 4), [40, 40]);
  assert.deepEqual([seen[1][0], seen[1][1], seen[1][4]], [0, 10, 5]);
  const [west, south, east, north, zoom] = seen[2];
  assert.ok(west >= 0 && south >= 10 && east <= 40 && north <= 40 && zoom > 0, `${seen[2]}`);
  assert.deepEqual(seen[3], seen[2]);
  assert.ok(seen[4][0] < -90);
  assert.equal(seen[5][0], 0);
  assert.deepEqual(seen[6], seen[5]);
  assert.deepEqual(after, area);
  // Taking the limits away moves nothing, and neither does setting the same ones again.
  assert.equal(heard.filter((type) => type === "moveend").length, 4);
});

test("a map can go out below zoom 0, down to -2, unless its minZoom says otherwise", async () => {
  const { seen } = await browser.run(use, { options: { center: [0, 0], zoom: 0 }, does: [
    ["setZoom", -5], ["setMinZoom", 1], ["setZoom", -1]] });
  assert.ok(seen[1][4] < 0, `${seen[1]}`);
  assert.equal(seen[3][4], 1);
});

test("without copies, the world is never narrower than the map", async () => {
  const { seen, copies } = await browser.run(use, { options: { renderWorldCopies: false, center: [0, 0], zoom: 0 }, does: [["panTo", [170, 0], { duration: 0 }], ["setRenderWorldCopies"]] });
  assert.ok(seen[0][0] >= -180 && seen[0][2] <= 180, `${seen[0]}`);
  assert.ok(Math.abs(seen[1][2] - 180) < 1e-6, `${seen[1]}`);
  assert.equal(copies, true);
});
