// Compares how long our pictures and MapLibre's take. `scripts/speed.sh` starts it.
// Usage: node run.js MAPLIBRE [TEXT]

import { openBrowser } from "../browser/open_browser.js";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";

const [maplibre, text = ""] = process.argv.slice(2);
const ROUNDS = 3; // They take turns, so that a busy moment of the computer does not hit only one of them.

const browser = await openBrowser({ card: true, folders: { "/library/": resolve(maplibre), "/speed/": fileURLToPath(new URL(".", import.meta.url)) } });
const at = (times, part) => times.toSorted((a, b) => a - b)[Math.floor(part * (times.length - 1))].toFixed(1).padStart(7);
try {
  const names = await browser.run(async () => (await import("/speed/turn.js")).names());
  console.log("Milliseconds for a picture:         usual  1 in 20    worst  one tap  first");
  for (const name of names.filter((name) => name.includes(text))) {
    const all = { ours: [], MapLibre: [] };
    const taps = { ours: [], MapLibre: [] };
    const first = { ours: [], MapLibre: [] }; // until all of the map is there
    let card;
    for (let round = 0; round < ROUNDS; round++) {
      for (const who of Object.keys(all)) {
        const told = await browser.run(async (_, given) => (await import("/speed/turn.js")).turn(given), { name, ours: who === "ours" });
        if (told.errors.length) throw new Error(`${name}, ${who}: ${told.errors[0]}`);
        all[who].push(...told.times);
        taps[who].push(...told.taps);
        first[who].push(told.first);
        card = told.card;
      }
    }
    if (name === names[0]) console.log(`(${card})`);
    for (const [who, times] of Object.entries(all)) console.log(`${name.padEnd(23)} ${who.padEnd(9)} ${at(times, 0.5)}  ${at(times, 0.95)}  ${at(times, 1)}  ${at(taps[who], 0.5)}  ${at(first[who], 0.5)}`);
  }
} finally { await browser.close(); }
