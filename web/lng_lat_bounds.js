import { LngLat, wrapLng } from "./lng_lat.js";

/** A west and east brought into -180..180, as one interval on the circle of longitudes. */
const interval = (area) => {
  const west = wrapLng(area.getWest()), east = wrapLng(area.getEast());
  return [west, west > east ? east + 360 : east];
};

/** An area between two corners, in degrees. */
export class LngLatBounds {
  #west = Infinity;
  #south = Infinity;
  #east = -Infinity;
  #north = -Infinity;

  /** From the southwest and northeast corners, a list of those, or `[west, south, east, north]`. Without any, it is empty. */
  constructor(...given) {
    const all = given.length === 1 ? given[0] : given;
    if (!all?.length) return;
    const [sw, ne] = all.length === 4 ? [all.slice(0, 2), all.slice(2)] : all;
    // The west can be more than the east, so this does not sort them.
    ({ lng: this.#west, lat: this.#south } = LngLat.convert(sw));
    ({ lng: this.#east, lat: this.#north } = LngLat.convert(ne));
  }

  static convert(area) { return area instanceof LngLatBounds ? area : new LngLatBounds(area); }
  static fromLngLat(center, radius = 0) { return LngLat.convert(center).toBounds(radius); }

  setNorthEast(place) {
    ({ lng: this.#east, lat: this.#north } = LngLat.convert(place));
    return this;
  }
  setSouthWest(place) {
    ({ lng: this.#west, lat: this.#south } = LngLat.convert(place));
    return this;
  }

  /** Makes it large enough for a place or another area too. */
  extend(more) {
    const isArea = more instanceof LngLatBounds || (Array.isArray(more) && (more.length === 4 || typeof more[0] === "object"));
    const area = isArea ? LngLatBounds.convert(more) : new LngLatBounds(more, more);
    this.#west = Math.min(this.#west, area.getWest());
    this.#south = Math.min(this.#south, area.getSouth());
    this.#east = Math.max(this.#east, area.getEast());
    this.#north = Math.max(this.#north, area.getNorth());
    return this;
  }

  contains(place) {
    const { lng, lat } = LngLat.convert(place);
    const across = this.#west <= this.#east ? lng >= this.#west && lng <= this.#east : lng >= this.#west || lng <= this.#east;
    return across && lat >= this.#south && lat <= this.#north;
  }

  /** Whether the two areas share any point, also across the 180th meridian. */
  intersects(other) {
    const area = LngLatBounds.convert(other);
    if (this.isEmpty() || area.isEmpty()) return false;
    if (area.getNorth() < this.#south || area.getSouth() > this.#north) return false;
    if (Math.abs(this.#east - this.#west) >= 360 || Math.abs(area.getEast() - area.getWest()) >= 360) return true;
    const [a0, a1] = interval(this), [b0, b1] = interval(area);
    return [-360, 0, 360].some((by) => b0 + by <= a1 && b1 + by >= a0);
  }

  /** A new area with its east moved by 360 when it crosses the 180th meridian. */
  adjustAntiMeridian() {
    if (this.isEmpty()) return new LngLatBounds();
    const east = this.#east < this.#west ? this.#east + 360 : this.#east;
    return new LngLatBounds([this.#west, this.#south], [east, this.#north]);
  }

  isEmpty() { return this.#west === Infinity; }
  get _sw() { return this.getSouthWest(); }
  get _ne() { return this.getNorthEast(); }
  getWest() { return this.#west; }
  getSouth() { return this.#south; }
  getEast() { return this.#east; }
  getNorth() { return this.#north; }
  getSouthWest() { return new LngLat(this.#west, this.#south); }
  getSouthEast() { return new LngLat(this.#east, this.#south); }
  getNorthWest() { return new LngLat(this.#west, this.#north); }
  getNorthEast() { return new LngLat(this.#east, this.#north); }
  getCenter() { return new LngLat((this.#west + this.#east) / 2, (this.#south + this.#north) / 2); }
  toArray() { return [[this.#west, this.#south], [this.#east, this.#north]]; }
  toString() { return `LngLatBounds(${this.getSouthWest()}, ${this.getNorthEast()})`; }
}
