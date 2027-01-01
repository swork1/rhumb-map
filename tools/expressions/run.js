// Works out the expression tests of MapLibre's style spec, and compares the answers. `scripts/expressions.sh` starts it.
// Usage: node run.js WASM TESTS WAITING

import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { Memory } from "../../web/memory.js";

const [file, tests, list] = process.argv.slice(2);
const waiting = readFileSync(list, "utf8").split("\n").filter((line) => line && !line.startsWith("#"));
const { instance } = await WebAssembly.instantiate(readFileSync(file));
const wasm = instance.exports;
wasm.__wasm_call_ctors?.();
const memory = new Memory(wasm);

function ask(question) {
  const number = memory.withText(JSON.stringify(question), (at, size) => wasm.answer(at, size));
  return JSON.parse(memory.text(wasm.take_answer(number, 0, 0) >>> 0, (at, size) => wasm.take_answer(number, at, size)));
}

const PLAIN = ["number", "string", "boolean", "color", "resolvedImage", "formatted", "projectionDefinition"];
/** The type that a setting of a style has, or undefined when we do not know that kind yet. */
function typeOf(spec) {
  if (!spec) return null;
  if (spec.type === "array") return { value: PLAIN.includes(spec.value) ? spec.value : null, length: spec.length ?? null };
  return { enum: "string", filter: "boolean" }[spec.type] ?? PLAIN.find((name) => name === spec.type);
}

/** A list, written so that it is not taken for an expression. */
const ordinary = (value) => (Array.isArray(value) ? ["literal", value] : value);

/** The expected answers have six digits. */
function same(a, b) {
  if (typeof a === "number" && typeof b === "number") return Math.abs(a - b) <= 1.1e-5 * Math.max(Math.abs(a), Math.abs(b), 0.1);
  if (a === null || b === null || typeof a !== "object" || typeof b !== "object") return a === b;
  const names = Object.keys(a);
  return Array.isArray(a) === Array.isArray(b) && names.length === Object.keys(b).length && names.every((name) => name in b && same(a[name], b[name]));
}

/** The lists of places of points and lines. */
function partsOf({ type, coordinates } = {}) {
  return { Point: () => [[coordinates]], MultiPoint: () => [coordinates], LineString: () => [coordinates], MultiLineString: () => coordinates, Polygon: () => coordinates }[type]?.() ?? null;
}

/** Why our answer is not the expected one, or undefined. */
function trouble({ expression, globalState = {}, propertySpec, inputs = [], expected }) {
  const type = typeOf(propertySpec);
  if (type === undefined) return { notYet: `settings of type ${propertySpec.type}` };
  const moments = inputs.map(([{ zoom, availableImages: images, heatmapDensity, elevation, pitch = 0, bearing = 0, distanceFromCamera = 0, canonicalID: tile }, { properties, id, geometry, featureState }]) => ({ zoom, images, own: propertySpec?.type === "filter" ? [pitch, bearing, distanceFromCamera] : heatmapDensity ?? elevation, tile: tile && [tile.z, tile.x, tile.y], feature: { properties, id, shape: geometry?.type?.replace("Multi", ""), parts: partsOf(geometry), state: featureState } }));
  const answer = ask({ expression, state: globalState, type, filter: propertySpec?.type === "filter", tokens: propertySpec?.tokens, otherwise: ordinary(propertySpec?.default ?? null), moments });
  if (answer.result === "not yet") return { notYet: answer.why };
  const { result, isFeatureConstant, isZoomConstant } = expected.compiled;
  if (answer.result !== result) return { wrong: `${answer.result} ${answer.why ?? ""}, not ${result}` };
  if (result === "error") return;
  if (answer.feature === isFeatureConstant || answer.zoom === isZoomConstant) return { wrong: "says wrongly what it needs" };
  for (const [i, want] of (expected.outputs ?? []).entries()) {
    const got = answer.outputs[i];
    const good = want?.error ? got.error !== undefined : got.error === undefined && same(got.value, want);
    if (!good) return { wrong: `gives ${JSON.stringify(got)}, not ${JSON.stringify(want)}, for ${JSON.stringify(inputs[i])}` };
  }
}

const count = { right: 0, waiting: 0, wrong: 0 };
for (const path of readdirSync(tests, { recursive: true }).sort()) {
  if (!path.endsWith("test.json")) continue;
  const name = path.replaceAll("\\", "/").replace("/test.json", "");
  const test = JSON.parse(readFileSync(join(tests, path), "utf8"));
  const { wrong, notYet } = trouble(test) ?? {};
  if (!wrong && !notYet) {
    count.right++;
  } else if (waiting.some((start) => name === start || name.startsWith(`${start}/`))) {
    count.waiting++;
  } else {
    count.wrong++;
    console.log(`FAIL ${name}: ${wrong ?? `needs ${notYet}`}\n     ${JSON.stringify(test.expression).slice(0, 200)}`);
  }
}
console.log(`expressions: ${count.right} right, ${count.waiting} waiting, ${count.wrong} wrong`);
process.exitCode = count.wrong || !count.right ? 1 : 0;
