import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { openBrowser } from "../tests/browser/open_browser.js";

// `scripts/package.sh` made this.
const folder = join(process.cwd(), ".cache", "package", "rhumb-map");
const samples = join(process.cwd(), ".cache", "samples");
const commit = readdirSync(samples).find((name) => /^[0-9a-f]{7,}$/.test(name));
const streets = join(samples, commit, "streets");
const [name] = readdirSync(streets).filter((name) => name.endsWith(".mvt"));

const browser = await openBrowser({ files: { "/tile.mvt": readFileSync(join(streets, name)) }, folders: { "/web/": folder } });
after(() => browser.close());

test("the package has what it names, and no tests", () => {
  const { exports, version } = JSON.parse(readFileSync(join(folder, "package.json")));
  for (const file of Object.values(exports).flatMap((one) => typeof one === "string" ? one : Object.values(one))) assert.ok(existsSync(join(folder, file)), file);
  assert.match(readFileSync(join(folder, "version.js"), "utf8"), new RegExp(`"${version}"`));
  assert.deepEqual(readdirSync(folder).filter((name) => name.includes(".test.")), []);
  assert.doesNotMatch(readFileSync(join(folder, "workshop_thread.js"), "utf8"), /^(import|export)\b/m);
});

test("the package draws, and its other thread works", async () => {
  const seen = await browser.run(async ({ Map }) => {
    const Usual = window.Worker;
    const seen = { answers: 0, errors: [] };
    window.Worker = class extends Usual {
      constructor(...all) {
        super(...all);
        this.addEventListener("message", () => { seen.answers++; });
        this.addEventListener("error", ({ message }) => seen.errors.push(message));
      }
    };
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 256px; height: 256px";
    const map = new Map({ container, center: [0, 0], zoom: 0, style: {
      version: 8, sources: { s: { type: "vector", tiles: ["/tile.mvt"], maxzoom: 0 } },
      layers: [{ id: "roads", type: "line", source: "s", "source-layer": "transportation" }],
    } });
    map.on("error", ({ error }) => seen.errors.push(error.message));
    await map.once("idle");
    seen.drawn = map.queryRenderedFeatures().length > 0;
    map.remove();
    window.Worker = Usual;
    return seen;
  });
  assert.deepEqual(seen.errors, []);
  assert.ok(seen.answers > 0 && seen.drawn, JSON.stringify(seen));
});
