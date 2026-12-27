import { LngLat } from "./lng_lat.js";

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

  isEmpty() { return this.#west === Infinity; }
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
