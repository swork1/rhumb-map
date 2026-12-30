// Keeps the place of a map in the address of its page, as `#zoom/latitude/longitude/bearing/pitch`, so that a link opens the same map.

const OFTEN = 300; // milliseconds. Some browsers refuse to change the address much more often.

export class Hash {
  #start;
  #timer;
  #engine;

  /** With a `name`, the place is behind it, as in `#name=1/2/3&other=4`, and the rest of the address belongs to the page. */
  constructor(engine, name) { this.#engine = engine; this.#start = name ? `${encodeURIComponent(name)}=` : ""; }

  /** The place in the address, for `jumpTo`, or `undefined`. */
  read() { return this.#engine.hashRead(location.hash, this.#start); }

  /** Follows the map, and moves it when someone changes the address, until `signal` stops it. */
  follow(map, signal) {
    map.on("moveend", () => { this.#timer ??= setTimeout(() => {
      this.#timer = undefined;
      const { lng, lat } = map.getCenter();
      const now = this.#engine.hashWrite(location.hash, this.#start, map.getZoom(), lng, lat, map.getBearing(), map.getPitch());
      if (now !== location.hash) history.replaceState(history.state, "", location.pathname + location.search + now);
    }, OFTEN); });
    window.addEventListener("hashchange", () => {
      const place = this.read();
      if (place) map.jumpTo(place);
    }, { signal });
    signal.addEventListener("abort", () => {
      clearTimeout(this.#timer);
      const now = this.#engine.hashWrite(location.hash, this.#start, NaN, 0, 0, 0, 0);
      if (now !== location.hash) history.replaceState(history.state, "", location.pathname + location.search + now);
    });
  }






}
