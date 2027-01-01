// The time for movement, fades and animation. A page can stop it.
let frozen = null;
export function now() { return frozen ?? performance.now(); }
export function setNow(ms) { if (!Number.isFinite(Number(ms))) throw new Error("setNow needs a finite time in milliseconds"); frozen = Number(ms); }
export function restoreNow() { frozen = null; }
export function isTimeFrozen() { return frozen !== null; }
