// Downloads for one map. All of them stop when the map gets another style or goes away.

const MOST = 64 * 1024 * 1024; // bytes of a file that comes whole

export class Downloads {
  #stop = new AbortController();

  /** Stops what is on its way. Nothing is heard of it any more. */
  stop() {
    this.#stop.abort();
    this.#stop = new AbortController();
  }

  /** The text of a file, or `undefined` when it was stopped. */
  text(url) {
    return this.#get(url, {}, async (answer) => {
      if (!answer.ok) throw new Error(`cannot download the style ${url}: ${answer.status}`);
      return answer.text();
    });
  }

  /** Bytes `start` up to `end` of a file, or all of it when `end` is 0, or `whole` when the server sent all of it. `undefined` when it was stopped. */
  part(url, start, end) {
    return this.#get(url, end ? { headers: { Range: `bytes=${start}-${end - 1}` } } : {}, async (answer) => {
      if (!answer.ok) throw new Error(`the server answered ${answer.status}`);
      const whole = answer.status !== 206;
      if (whole && answer.headers.get("content-length") > MOST) {
        answer.body?.cancel();
        throw new Error(end ? "the server cannot send parts of files, and the whole file is too large" : "the file is too large");
      }
      return { whole, bytes: new Uint8Array(await answer.arrayBuffer()) };
    });
  }

  async #get(url, options, read) {
    const { signal } = this.#stop;
    try {
      const result = await read(await fetch(url, { ...options, signal }));
      return signal.aborted ? undefined : result;
    } catch (error) {
      if (signal.aborted) return undefined;
      throw error;
    }
  }
}
