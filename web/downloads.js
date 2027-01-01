// Downloads for one map. All of them stop when the map gets another style or goes away.

import { AJAXError } from "./ajax_error.js";
import { protocolFor, protocolResponse } from "./protocols.js";

const MOST = 64 * 1024 * 1024; // bytes of a file that comes whole

/** An answer that is not a success, as an error with what the server said. */
async function httpError(answer, url, message) {
  let body = new Blob([]);
  try { body = await answer.blob(); } catch { /* the body cannot be read */ }
  return new AJAXError(message, answer.status, answer.statusText ?? "", url, body);
}

export class Downloads {
  #stop = new AbortController();
  #each = new Map();
  #epoch = 0;
  #transform;
  #refresh;
  #engine;

  /** `transform(url, kind)` of the page may return `{ url }` to use another address, and more of what `fetch` takes, such as `headers`. */
  constructor(transform, engine, refresh = true) {
    this.#transform = transform;
    this.#engine = engine;
    this.#refresh = refresh;
  }

  setTransform(transform) { this.#transform = transform; }
  get epoch() { return this.#epoch; }

  /** Stops what is on its way. Nothing is heard of it any more. */
  stop() {
    this.#stop.abort();
    for (const one of this.#each.values()) one.abort();
    this.#each.clear();
    this.#stop = new AbortController();
    this.#epoch += 1;
  }

  /** Stops one download by its order number. */
  cancel(number) {
    this.#each.get(number)?.abort();
    this.#each.delete(number);
  }

  /** The text of a file, or `undefined` when it was stopped. */
  text(url) {
    return this.#get(url, "Style", {}, undefined, async (answer) => {
      if (!answer.ok) throw await httpError(answer, url, `cannot download the style ${url}: ${answer.status}`);
      return answer.text();
    });
  }

  /** Bytes `start` up to `end` of a file, or all of it when `end` is 0, or `whole` when the server sent all of it. `undefined` when it was stopped.
   *  With `tile` there may be nothing at the address, and then it is `missing`.
   *  `kind` is what a page is told that it is for: "Source", "Tile", "Glyphs", "SpriteJSON", "SpriteImage" or "Image". */
  part(url, start, end, number, tile, kind) {
    const range = end ? end - start : 0;
    const options = { tile, range, ...(end && { headers: { Range: `bytes=${start}-${end - 1}` } }) };
    return this.#get(url, kind, options, number, async (answer) => {
      if (tile && answer.status === 404) return { missing: true };
      if (!answer.ok) throw await httpError(answer, url, `the server answered ${answer.status}`);
      const whole = answer.status !== 206;
      if (whole && answer.headers.get("content-length") > MOST) {
        answer.body?.cancel();
        throw new Error(end ? "the server cannot send parts of files, and the whole file is too large" : "the file is too large");
      }
      const expires = this.#engine.expiry(answer.headers.get("cache-control"), answer.headers.get("expires"), tile, this.#refresh);
      return { whole, bytes: new Uint8Array(await answer.arrayBuffer()), expires };
    });
  }

  async #get(url, kind, options, number, read) {
    const own = number === undefined ? undefined : new AbortController();
    if (own) this.#each.set(number, own);
    const { signal } = own ?? this.#stop;
    try {
      const { url: other = url, headers, ...more } = (await this.#transform?.(url, kind)) ?? {};
      const all = { ...Object.fromEntries(new Headers(headers)), ...options.headers };
      const load = protocolFor(other);
      const answer = load
        ? await protocolResponse(other.slice(0, other.indexOf("://")), load, other, kind, all, signal, options.tile, options.range)
        : await fetch(other, { ...more, headers: all, signal });
      if (answer === undefined) return undefined;
      const result = await read(answer);
      return signal.aborted ? undefined : result;
    } catch (error) {
      if (signal.aborted) return undefined;
      throw error instanceof Error ? error : new Error(String(error));
    } finally {
      if (own) this.#each.delete(number);
    }
  }
}
