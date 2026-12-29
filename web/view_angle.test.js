import assert from "node:assert/strict";
import { after, test } from "node:test";
import { openBrowser } from "../tests/browser/open_browser.js";

const browser = await openBrowser();
after(() => browser.close());

async function use({ Map }) {
  const container = document.body.appendChild(document.createElement("div"));
  container.style.cssText = "width: 400px; height: 300px";
  const data = { type: "Feature", id: 7, properties: {}, geometry: { type: "Point", coordinates: [10, 40] } };
  const style = { version: 8, sources: { s: { type: "geojson", data } }, layers: [{ id: "c", type: "circle", source: "s" }] };
  const map = new Map({ container, style, center: [10, 40], zoom: 10, pitch: 50 });
  await map.once("idle");
  const heard = [];
  for (const type of ["movestart", "move", "moveend", "zoom"]) map.on(type, (event) => heard.push([type, event.by]));
  const look = () => ({ angle: Math.round(map.getVerticalFieldOfView() * 100) / 100, north: map.unproject([200, 0]).lat, padding: map.getPadding() });
  const before = look();
  map.setVerticalFieldOfView(60, { by: "me" });
  map.setVerticalFieldOfView(60);
  const wide = look();
  map.setFeatureState({ source: "s", id: 7 }, { on: true });
  const state = map.getFeatureState({ source: "s", id: 7 });
  map.resetFeatureStates({ source: "s" });
  const states = [state, map.getFeatureState({ source: "s", id: 7 })];
  const letters = [map.getGlyphsUrl()];
  for (const url of ["/letters/{fontstack}/{range}.pbf", null]) letters.push(map.setGlyphsUrl(url).getGlyphsUrl());
  map.remove();
  return { before, wide, heard, states, letters };
}

test("a page changes how much a tilted map shows, forgets states, and changes where letters come from", async () => {
  const { before, wide, heard, states, letters } = await browser.run(use);
  assert.equal(before.angle, 36.87);
  assert.equal(wide.angle, 60);
  assert.ok(wide.north > before.north, `${before.north} ${wide.north}`);
  assert.deepEqual(wide.padding, { top: 0, right: 0, bottom: 0, left: 0 });
  assert.deepEqual(heard, [["movestart", "me"], ["move", "me"], ["moveend", "me"]]);
  assert.deepEqual(states, [{ on: true }, {}]);
  assert.deepEqual(letters, [null, "/letters/{fontstack}/{range}.pbf", null]);
});
