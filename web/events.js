// Lets a page listen to what happens on a map.

export class Evented {
  #listeners = new Map();

  on(type, listener) {
    if (typeof listener !== "function") throw new Error(`a listener for "${type}" must be a function`);
    if (!this.#listeners.has(type)) this.#listeners.set(type, []);
    this.#listeners.get(type).push({ listener, once: false });
    return this;
  }

  /** Without a listener, returns a promise of the event. */
  once(type, listener) {
    if (listener === undefined) return new Promise((resolve) => this.once(type, resolve));
    this.on(type, listener);
    this.#listeners.get(type).at(-1).once = true;
    return this;
  }

  off(type, listener) {
    const kept = (this.#listeners.get(type) ?? []).filter((entry) => entry.listener !== listener);
    this.#listeners.set(type, kept);
    return this;
  }

  listens(type) { return (this.#listeners.get(type) ?? []).length > 0; }

  /** All listeners get the same event. */
  fire(type, event = {}) {
    Object.assign(event, { type, target: this });
    // A copy, because a listener may add or take away others.
    const now = [...(this.#listeners.get(type) ?? [])];
    // An error that nobody listens to must not go unseen.
    if (type === "error" && now.length === 0) console.error(event.error);
    for (const entry of now) {
      const left = this.#listeners.get(type);
      if (!left.includes(entry)) continue;
      if (entry.once) left.splice(left.indexOf(entry), 1);
      entry.listener.call(this, event);
    }
    return this;
  }
}

/** Subscribes `[type, listener]` pairs or `{ type: listener }` to `map`, returning a function that removes them. */
export function listen(map, handlers) {
  const pairs = Array.isArray(handlers) ? handlers : Object.entries(handlers);
  for (const [type, listener] of pairs) map.on(type, listener);
  return () => { for (const [type, listener] of pairs) map.off(type, listener); };
}
