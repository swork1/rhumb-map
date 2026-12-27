import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, test } from "node:test";
import { openBrowser } from "../tests/browser/open_browser.js";

// `scripts/setup-samples.sh` puts them there.
const [, commit] = /RHUMB_TILE_COMMIT=(\w+)/.exec(readFileSync(new URL("../scripts/pins.sh", import.meta.url), "utf8"));
const samples = new URL(`../.cache/samples/${commit}/`, import.meta.url);
const island = readFileSync(new URL("island.rhumb", samples));
const broken = Buffer.from(island);
broken.fill(255, 8000); // The start is fine, and the tiles are not.
const files = {
  "/island.rhumb": island, "/broken.rhumb": broken, "/short.rhumb": island.subarray(0, 300), "/no.rhumb": "not a map",
};
const browser = await openBrowser({ files });
after(() => browser.close());

/** Runs in the page: draws land in red on white, and tells what happened. */
async function draw({ Map }, { url, lose, twice, color = "red" }) {
  const container = document.body.appendChild(document.createElement("div"));
  container.style.cssText = "width: 256px; height: 256px";
  const layers = [
    { id: "back", type: "background", paint: { "background-color": "white" } },
    { id: "land", type: "fill", source: "map", "source-layer": "land", paint: { "fill-color": color } },
  ];
  const style = { version: 8, sources: { map: { type: "vector", url } }, layers };
  const asked = [];
  const { fetch } = window;
  window.fetch = (address, options) => {
    if (String(address).includes(".rhumb")) asked.push(options.headers.Range);
    return fetch(address, options);
  };
  const map = new Map({ container, style, center: { lng: -61.875, lat: 27.7 }, zoom: 2, preserveDrawingBuffer: true });
  const errors = [];
  const events = [];
  map.on("error", ({ error }) => errors.push(error.message));
  for (const type of ["load", "idle"]) map.on(type, () => events.push(type));
  const soon = map.loaded();
  if (twice) { await map.once("render"); map.setStyle(style); }
  await map.once("idle");
  const gl = map.getCanvas().getContext("webgl2");
  if (lose) {
    const loss = gl.getExtension("WEBGL_lose_context");
    const back = new Promise((resolve) => map.getCanvas().addEventListener("webglcontextrestored", resolve));
    loss.loseContext();
    await new Promise((resolve) => setTimeout(resolve, 50));
    loss.restoreContext();
    await back;
    await map.once("idle");
  }
  const pixels = new Uint8Array(4 * 256 * 256);
  gl.readPixels(0, 0, 256, 256, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
  let red = 0;
  for (let i = 0; i < pixels.length; i += 4) if (pixels[i] === 255 && pixels[i + 1] === 0) red++;
  const loaded = map.loaded();
  map.remove();
  window.fetch = fetch;
  return { red: red / (256 * 256), errors, events, asked, soon, loaded };
}

test("areas come from the parts of a file that are needed", async () => {
  const seen = await browser.run(draw, { url: "/island.rhumb" });
  assert.deepEqual(seen.errors, []);
  assert.ok(seen.red > 0.2 && seen.red < 0.95, `${seen.red} is land`);
  assert.deepEqual(seen.events, ["load", "idle"]);
  assert.equal(seen.soon, false);
  assert.equal(seen.loaded, true);
  assert.equal(seen.asked[0], "bytes=0-16383");
  assert.equal(new Set(seen.asked).size, seen.asked.length, "a part was asked for twice");
});

test("a server that only sends whole files is fine, and so is another style or a lost graphics card", async () => {
  const { red } = await browser.run(draw, { url: "/island.rhumb" });
  for (const given of [{ url: "/island.rhumb?whole" }, { url: "/island.rhumb", twice: true }, { url: "/island.rhumb", lose: true }]) {
    const seen = await browser.run(draw, given);
    assert.deepEqual(seen.errors, [], JSON.stringify(given));
    assert.equal(seen.red, red, JSON.stringify(given));
  }
});

test("colors that differ by feature also come back with a lost graphics card", async () => {
  const color = ["match", ["get", "kind"], "island", "red", "blue"];
  const { red, errors } = await browser.run(draw, { url: "/island.rhumb", color });
  assert.deepEqual(errors, []);
  assert.ok(red > 0.2 && red < 0.95, `${red} is an island`);
  assert.equal((await browser.run(draw, { url: "/island.rhumb", color, lose: true })).red, red);
});

test("a file that is missing or broken is an error, and the rest of the map still draws", async () => {
  for (const [url, why] of [["/missing.rhumb", /404/], ["/no.rhumb", /no\.rhumb: /], ["/short.rhumb", /ends early|short/], ["/broken.rhumb", /broken\.rhumb: /]]) {
    const seen = await browser.run(draw, { url });
    assert.equal(seen.red, 0, url);
    assert.ok(seen.errors.length > 0, url);
    assert.match(seen.errors[0], why);
    assert.deepEqual(seen.events, ["load", "idle"], url);
    assert.ok(seen.asked.length < 20, `${url} was asked for ${seen.asked.length} times`);
  }
});

test("a center that is not on the earth is refused", async () => {
  const said = await browser.run(({ Map }) => {
    try { new Map({ container: document.body, center: [0, 91] }); } catch (error) { return error.message; }
  });
  assert.match(said, /not a place on the earth/);
});
