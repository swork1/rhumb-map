// Keeps the place of a map in the address of its page, as `#zoom/latitude/longitude/bearing/pitch`, so that a link opens the same map.

const OFTEN = 300; // milliseconds. Some browsers refuse to change the address much more often.

export class Hash {
  #map;
  #start;
  #timer;

  /** With a `name`, the place is behind it, as in `#name=1/2/3&other=4`, and the rest of the address belongs to the page. */
  constructor(name) { this.#start = name ? `${encodeURIComponent(name)}=` : ""; }

  /** The place in the address, for `jumpTo`, or `undefined`. */
  read() {
    const own = this.#parts().find((part) => this.#isOwn(part));
    if (own === undefined || !isPlace(own.slice(this.#start.length))) return undefined;
    const [zoom, lat, lng, bearing = 0, pitch = 0] = own.slice(this.#start.length).split("/").map(Number);
    return { center: [lng, lat], zoom, bearing, pitch };
  }

  /** Follows the map, and moves it when someone changes the address, until `signal` stops it. */
  follow(map, signal) {
    this.#map = map;
    map.on("moveend", () => { this.#timer ??= setTimeout(() => this.#write(), OFTEN); });
    window.addEventListener("hashchange", () => {
      const place = this.read();
      if (place) map.jumpTo(place);
    }, { signal });
    signal.addEventListener("abort", () => {
      clearTimeout(this.#timer);
      this.#replace([]);
    });
  }

  #parts() { return location.hash.slice(1).split("&").filter((part) => part !== ""); }

  /** Without a name, it is what looks like a place. */
  #isOwn(part) { return this.#start ? part.startsWith(this.#start) : isPlace(part); }

  #write() {
    this.#timer = undefined;
    const map = this.#map;
    const zoom = map.getZoom();
    const { lng, lat } = map.getCenter();
    // As many digits as it takes to be right to half a pixel.
    const digits = Math.max(0, Math.ceil(Math.log10((512 * 2 ** zoom) / 360 / 0.5)));
    const place = [round(zoom, 2), round(lat, digits), round(lng, digits), round(map.getBearing(), 1), round(map.getPitch(), 0)];
    while (place.length > 3 && place.at(-1) === 0) place.pop();
    this.#replace([this.#start + place.join("/")]);
  }

  #replace(own) {
    const parts = this.#parts();
    const at = parts.findIndex((part) => this.#isOwn(part));
    if (at < 0) parts.push(...own);
    else parts.splice(at, 1, ...own);
    const now = parts.length > 0 ? `#${parts.join("&")}` : "";
    if (now !== location.hash) history.replaceState(history.state, "", location.pathname + location.search + now);
  }
}

function isPlace(text) {
  const numbers = text.split("/");
  return numbers.length >= 3 && numbers.length <= 5 && numbers.every((n) => n !== "" && Number.isFinite(Number(n))) && Math.abs(numbers[1]) <= 90;
}

const round = (n, digits) => Number(n.toFixed(digits)) + 0; // and never -0
