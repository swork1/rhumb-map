import assert from "node:assert/strict";
import { after, test } from "node:test";
import { openBrowser } from "../tests/browser/open_browser.js";

const browser = await openBrowser();
after(() => browser.close());

/** Runs in the page: makes a map with this address, moves it, and changes the address. Tells the place and the address each time. */
async function use({ Map }, { before, hash, address }) {
  const container = document.body.appendChild(document.createElement("div"));
  container.style.cssText = "width: 400px; height: 300px";
  history.replaceState(null, "", before);
  const map = new Map({ container, hash, center: [1, 2], zoom: 3 });
  const look = () => ({ place: [map.getZoom(), map.getCenter().lat, map.getCenter().lng, map.getBearing(), map.getPitch()].map((n) => Math.round(n * 1e4) / 1e4), address: location.hash });
  const seen = [look()];
  map.jumpTo({ center: [12.3456789, -5.4321], zoom: 6.123, bearing: 0, pitch: 0 });
  await new Promise((done) => setTimeout(done, 350));
  seen.push(look());
  const changed = new Promise((done) => window.addEventListener("hashchange", done, { once: true }));
  location.hash = address;
  await changed;
  seen.push(look());
  map.remove();
  seen.push(location.hash);
  history.replaceState(null, "", " ");
  return seen;
}

test("the address has the place of the map", async () => {
  const seen = await browser.run(use, { before: "#5/10/20/30/40", hash: true, address: "#4/-1/-2" });
  assert.deepEqual(seen, [{ place: [5, 10, 20, 30, 40], address: "#5/10/20/30/40" }, { place: [6.123, -5.4321, 12.3457, 0, 0], address: "#6.12/-5.432/12.346" },
    { place: [4, -1, -2, 0, 0], address: "#4/-1/-2" }, ""]);
});

test("with a name, the rest of the address stays, and what is no place moves nothing", async () => {
  const seen = await browser.run(use, { before: "#a=1&map=x/y/z", hash: "map", address: "#a=2&map=4/95/2" });
  assert.deepEqual(seen[0].place, [3, 2, 1, 0, 0]);
  assert.equal(seen[1].address, "#a=1&map=6.12/-5.432/12.346");
  assert.deepEqual(seen[2].place, seen[1].place);
  assert.equal(seen[3], "#a=2");
});
