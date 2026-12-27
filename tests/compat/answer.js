// Compares the features that a map found with those that a test expects.

/** The same up to ten digits, as MapLibre asks of itself. */
function same(a, b) {
  if (typeof a === "number" && typeof b === "number") return Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a));
  if (a === null || b === null || typeof a !== "object" || typeof b !== "object") return a === b;
  const names = Object.keys(a);
  return names.length === Object.keys(b).length && names.every((name) => name in b && same(a[name], b[name]));
}

export function compareAnswer(got, wanted) {
  if (same(got, wanted)) return { result: "pass" };
  const at = got.findIndex((one, i) => !same(one, wanted[i]));
  const show = (one) => JSON.stringify(one)?.slice(0, 140) ?? "nothing";
  const first = at < 0 ? got.length : at;
  return { result: "differs", why: `found ${got.length}, not ${wanted.length}. The first that differs: ${show(got[first])}, not ${show(wanted[first])}` };
}
