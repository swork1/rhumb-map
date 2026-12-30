// Runs render and query tests in a few browsers at once. `scripts/compat.sh` starts it, and says what to do with the results.
// Usage: node run.js TESTS QUERIES PIXELMATCH LIBRARY REPORT < names > results

import { readFileSync, writeFileSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import { availableParallelism } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { openBrowser } from "../browser/open_browser.js";

const [tests, queries, pixelmatch, library, report] = process.argv.slice(2);
const names = readFileSync(0, "utf8").split("\n").filter(Boolean);
const ours = library === "web";
const folders = {
  "/compat/": fileURLToPath(new URL(".", import.meta.url)),
  "/assets/": resolve(tests, "assets"),
  "/tests/": resolve(tests, "render/tests"),
  "/pixelmatch/": resolve(pixelmatch),
  "/library/": resolve(library),
};
const entry = ours ? "/library/index.js" : "/library/dist/maplibre-gl.mjs";
// Only the picture tests need MapLibre's test fonts. A missing font must never stop a page.
const head = `<style>
@font-face { font-family: "MapLibre Test CJK Serif"; src: url("/assets/font/NotoSerifCJKjp-Regular.woff2") format("woff2"); }
@font-face { font-family: "MapLibre Test CJK Layer"; src: url("/assets/font/NotoSerifCJKjp-Regular.woff2") format("woff2"); size-adjust: 75%; }
</style>`;

/** What the page needs to know of a test. */
async function read(name) {
  if (name.startsWith("query/")) {
    const [style, answer] = await Promise.all(["style.json", "expected.json"].map((file) => readFile(join(queries, name.slice(6), file), "utf8")));
    return { name, style, answer: JSON.parse(answer), ours, entry };
  }
  const folder = join(tests, "render/tests", name);
  const style = await readFile(join(folder, "style.json"), "utf8");
  const expected = (await readdir(folder)).filter((file) => /^expected.*\.png$/.test(file))
    .map((file) => `/tests/${name.split("/").map(encodeURIComponent).join("/")}/${file}`);
  return { name, style, expected, ours, entry };
}

// The tests expect their own server, with the assets at the top.
const edit = (text, server) => text.replaceAll(/local:\/\/|http:\/\/localhost:2900\//g, `${server}/assets/`);

const results = [];
const pictures = [];

async function work() {
  let browser = await openBrowser({ folders, edit, head });
  while (names.length > 0) {
    const name = names.shift();
    let result;
    try {
      const test = await read(name);
      result = await browser.run(async (_, given) => (await import("/compat/draw.js")).draw(given), test);
    } catch (error) {
      result = { result: "error", why: error.message };
      // The page may still be busy with this test, so start a new one.
      await browser.close();
      browser = await openBrowser({ folders, edit, head });
    }
    results.push(`${result.result} ${name} ${(result.why ?? "").replaceAll(/\s+/g, " ").slice(0, 300)}`.trim());
    if (result.pictures && pictures.length < 100) pictures.push({ name, why: result.why, ...result.pictures });
  }
  await browser.close();
}

// Each browser draws with several threads, so a few of them already keep a computer busy.
await Promise.all(Array.from({ length: Math.min(names.length, 4, Math.ceil(availableParallelism() / 4)) }, work));
console.log(results.sort().join("\n"));

const escape = (text) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;");
writeFileSync(report, `<!doctype html><meta charset="utf-8"><title>Pictures that differ</title>
<style>body { font: 16px sans-serif } img { border: 1px solid #999; margin-right: 8px }</style>
<p>For each test: MapLibre's picture, ours, and where they differ.</p>
${pictures.map(({ name, why, wanted, got, differs }) =>
  `<h2>${escape(name)}</h2><p>${escape(why)}</p>${[wanted, got, differs].map((src) => `<img src="${src}" alt="">`).join("")}`).join("\n")}
`);
