import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { openBrowser } from "../tests/browser/open_browser.js";

const samples = join(process.cwd(), ".cache", "samples");
const commit = readdirSync(samples).find((name) => /^[0-9a-f]{7,}$/.test(name));
const [, lon, lat] = /"center":\[([-\d.]+),([-\d.]+)/.exec(readFileSync(join(samples, commit, "streets.rhumb")).subarray(0, 4096).toString("latin1"));
const files = Object.fromEntries(readdirSync(join(samples, commit, "streets")).map((name) => [`/streets/${name}`, readFileSync(join(samples, commit, "streets", name))]));

const browser = await openBrowser({ files });
after(() => browser.close());

test("draws the same with another thread, without one, and when it breaks", async () => {
  const seen = await browser.run(async ({ Map }, center) => {
    const Usual = window.Worker;
    let jobs = 0;
    const draw = async (Thread) => {
      window.Worker = Thread;
      const container = document.body.appendChild(document.createElement("div"));
      container.style.cssText = "width: 256px; height: 256px";
      const map = new Map({
        container, interactive: false, attributionControl: false, preserveDrawingBuffer: true, center, zoom: 13.4,
        style: {
          version: 8, sources: { s: { type: "vector", tiles: ["/streets/{z}-{x}-{y}.mvt"], minzoom: 12, maxzoom: 14 } },
          layers: [
            { id: "building", type: "fill", source: "s", "source-layer": "building", paint: { "fill-color": "#b09080" } },
            { id: "roads", type: "line", source: "s", "source-layer": "transportation", filter: ["has", "class"], paint: { "line-color": ["match", ["get", "class"], "minor", "red", "blue"], "line-width": 2 } },
            { id: "poi", type: "circle", source: "s", "source-layer": "poi", paint: { "circle-color": "purple" } },
          ],
        },
      });
      const errors = [];
      map.on("error", ({ error }) => errors.push(error.message));
      await map.once("idle");
      const gl = map.getCanvas().getContext("webgl2");
      const pixels = new Uint8Array(256 * 256 * 4);
      gl.readPixels(0, 0, 256, 256, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      map.remove();
      return { pixels, errors };
    };
    const none = await draw(class { constructor() { throw new Error("no threads"); } });
    // This one starts, and then stops at the first job.
    const broken = await draw(class { postMessage() { setTimeout(() => this.onerror?.(new Event("error", { cancelable: true }))); } terminate() {} });
    const usual = await draw(class extends Usual { postMessage(...all) { jobs += all.length > 1 ? 1 : 0; super.postMessage(...all); } });
    const same = (a, b) => a.pixels.every((n, i) => n === b.pixels[i]);
    return {
      jobs, errors: [...none.errors, ...broken.errors, ...usual.errors], colors: new Set(new Uint32Array(usual.pixels.buffer)).size,
      same: [same(none, usual), same(broken, usual)],
    };
  }, [Number(lon), Number(lat)]);
  assert.deepEqual(seen.errors, []);
  assert.deepEqual(seen.same, [true, true]);
  assert.ok(seen.jobs > 0 && seen.colors > 10, JSON.stringify(seen));
});

test("a property of vector tiles can be the id, also when another thread makes the shapes", async () => {
  const seen = await browser.run(async ({ Map }, center) => {
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 256px; height: 256px";
    const map = new Map({
      container, attributionControl: false, preserveDrawingBuffer: true, center, zoom: 13.4,
      style: {
        version: 8, sources: { s: { type: "vector", tiles: ["/streets/{z}-{x}-{y}.mvt"], minzoom: 12, maxzoom: 14, promoteId: { transportation: "class" } } },
        layers: [{ id: "roads", type: "line", source: "s", "source-layer": "transportation", paint: { "line-color": ["case", ["boolean", ["feature-state", "on"], false], "#f00", "#00f"], "line-width": 4 } }],
      },
    });
    const count = async () => {
      await map.once("idle");
      const pixels = new Uint8Array(256 * 256 * 4);
      const gl = map.getCanvas().getContext("webgl2");
      gl.readPixels(0, 0, 256, 256, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      const all = [...new Uint32Array(pixels.buffer)];
      return [all.filter((n) => n === 0xff0000ff).length > 100, all.filter((n) => n === 0xffff0000).length > 100];
    };
    const colors = [await count()];
    map.setFeatureState({ source: "s", sourceLayer: "transportation", id: "minor" }, { on: true });
    colors.push(await count());
    const found = map.queryRenderedFeatures();
    map.remove();
    return { colors, count: found.length, right: found.every(({ id, properties, state }) => id === properties.class && (state.on === true) === (id === "minor")) };
  }, [Number(lon), Number(lat)]);
  assert.deepEqual(seen.colors, [[false, true], [true, true]]);
  assert.ok(seen.count > 1 && seen.right, JSON.stringify(seen));
});
