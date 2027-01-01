// Protocols that a page adds for downloads of all the maps on the page.

const registry = new Map();
const TYPES = { Style: "json", Source: "json", SpriteJSON: "json", Tile: "arrayBuffer", Glyphs: "arrayBuffer", FontFace: "arrayBuffer", SpriteImage: "image", Image: "image" };
const typeOf = (kind, url) => kind === "Source" && /\.rhumb(?:[?#]|$)/.test(url) ? "arrayBuffer" : TYPES[kind] ?? "arrayBuffer";

function check(name) {
  if (typeof name !== "string" || !name || /[:/]/.test(name)) throw new Error(`"${name}" is not a name for a protocol`);
}

/** Adds `load(request, abortController)` for addresses that start with `name://`. It returns a promise of `{ data, cacheControl, expires }`. */
export function addProtocol(name, load) {
  check(name);
  if (typeof load !== "function") throw new Error(`the protocol "${name}" needs a function to load`);
  registry.set(name, load);
}

export function removeProtocol(name) {
  check(name);
  registry.delete(name);
}

/** The function that loads `url`, when its protocol is registered. */
export function protocolFor(url) {
  if (typeof url !== "string") return undefined;
  const at = url.indexOf("://");
  return at > 0 ? registry.get(url.slice(0, at)) : undefined;
}

/** The bytes that a protocol answered, or `undefined` when there are none. */
async function bytesOf(data, type) {
  if (data === undefined || data === null) return undefined;
  if (data instanceof ArrayBuffer) return new Uint8Array(data);
  if (ArrayBuffer.isView(data)) return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  if (typeof Blob !== "undefined" && data instanceof Blob) return new Uint8Array(await data.arrayBuffer());
  if (typeof data === "string") return new TextEncoder().encode(data);
  if (type === "json" && typeof data === "object") return new TextEncoder().encode(JSON.stringify(data));
  throw new Error(`a protocol answered with something that is not bytes${type === "json" ? " or a JSON object" : ""}`);
}

function headersOf(answer) {
  const headers = {};
  if (typeof answer.cacheControl === "string") headers["cache-control"] = answer.cacheControl;
  if (answer.expires instanceof Date) headers.expires = answer.expires.toUTCString();
  else if (typeof answer.expires === "string") headers.expires = answer.expires;
  return headers;
}

/** Calls a protocol for `url` and answers like `fetch`, or gives `undefined` when the download was stopped. */
export async function protocolResponse(name, load, url, kind, headers, signal, tile, range) {
  const control = new AbortController();
  const stop = () => control.abort();
  if (signal.aborted) return undefined;
  signal.addEventListener("abort", stop, { once: true });
  let wake;
  const aborted = new Promise((_, fail) => { wake = () => fail(new Error("aborted")); signal.addEventListener("abort", wake, { once: true }); });
  try {
    const type = typeOf(kind, url);
    const request = { url, type, ...(Object.keys(headers).length > 0 && { headers }) };
    const pending = Promise.resolve().then(() => load(request, control));
    let answer;
    try { answer = await Promise.race([pending, aborted]); } catch (error) { if (signal.aborted) return undefined; throw error; }
    if (signal.aborted) return undefined;
    if (!answer || typeof answer !== "object") throw new Error(`the protocol "${name}" answered nothing`);
    const bytes = await bytesOf(answer.data, type);
    if (tile && (!bytes || bytes.length === 0)) return new Response(null, { status: 404 });
    if (!bytes) throw new Error(`the protocol "${name}" answered no data`);
    return new Response(bytes, { status: range && bytes.length === range ? 206 : 200, headers: headersOf(answer) });
  } finally {
    signal.removeEventListener("abort", stop);
    signal.removeEventListener("abort", wake);
  }
}
