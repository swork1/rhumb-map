// The calls of a page that move a map, or ask where it looks. How it moves is worked out in `pkg/view` and `pkg/camera`.

import { Evented } from "./events.js";
import { LngLat } from "./lng_lat.js";
import { LngLatBounds } from "./lng_lat_bounds.js";
import { pointOf } from "./point.js";
import { readFit, readTrip } from "./trip.js";

/** Names something that is not supported yet. */
export const warn = (what) => console.warn(`Rhumb Map: not supported yet: ${what}`);

/** What a `Map` can do with its place. */
export class Moves extends Evented {
  #engine;
  #size;
  #changed;
  #isRemoved;

  /** `size` gives the size of the map in pixels of the page, and `changed` gets the names of what happened. */
  constructor(engine, { size, changed, isRemoved }) {
    super();
    this.#engine = engine;
    this.#size = size;
    this.#changed = changed;
    this.#isRemoved = isRemoved;
  }

  getCenter() { return new LngLat(...this.#engine.where(this.#size()).slice(0, 2)); }
  getZoom() { return this.#engine.where(this.#size())[2]; }
  getMinZoom() { return this.#engine.where(this.#size())[3]; }
  getMaxZoom() { return this.#engine.where(this.#size())[4]; }
  setMinZoom(zoom) { return this.#limitZoom(zoom ?? 0, undefined); }
  setMaxZoom(zoom) { return this.#limitZoom(undefined, zoom ?? 22); }

  // The map lies flat with north on top for now.
  getBearing() { return 0; }
  getPitch() { return 0; }

  /** Moves smoothly. `web/trip.js` lists the options. */
  easeTo(options) { return this.#go(false, options); }
  /** Zooms out, goes there, and zooms in again. */
  flyTo(options) { return this.#go(true, options); }
  panTo(center, options) { return this.easeTo({ ...options, center }); }
  zoomTo(zoom, options) { return this.easeTo({ ...options, zoom }); }
  /** Another call before the map is there goes on from where it was going. */
  zoomIn(options) { return this.zoomTo(this.#engine.where(this.#size())[5] + 1, options); }
  zoomOut(options) { return this.zoomTo(this.#engine.where(this.#size())[5] - 1, options); }

  /** Shows what is so many pixels to the right and down. */
  panBy(by, options) {
    const [right, down] = pointOf(by);
    return this.panTo(this.getCenter(), { ...options, offset: [-right, -down] });
  }

  /** Goes to where all of an area can be seen. */
  fitBounds(area, { linear = false, padding, offset, maxZoom, ...rest } = {}) {
    const camera = this.cameraForBounds(area, { padding, offset, maxZoom });
    return camera ? this.#go(!linear, { ...rest, ...camera }) : this;
  }

  /** The `{ center, zoom }` to see all of an area, or `undefined` when the padding leaves no room for it. */
  cameraForBounds(area, options) {
    const found = this.#engine.fit(readFit(area, options), this.#size());
    if (found) return { center: new LngLat(found[0], found[1]), zoom: found[2] };
    console.warn("Rhumb Map: the padding leaves no room for the area");
  }

  /** The area that can be seen. */
  getBounds() {
    const { width, height } = this.#size();
    return new LngLatBounds(this.unproject([0, height]), this.unproject([width, 0]));
  }

  /** The map stays where it is now. */
  stop() {
    if (!this.#isRemoved()) this.#changed(this.#engine.stop());
    return this;
  }

  setCenter(center) { return this.jumpTo({ center }); }
  setZoom(zoom) { return this.jumpTo({ zoom }); }

  /** Where a place on the earth is on the map, in pixels of the page. */
  project(place) {
    const [x, y] = this.#engine.point(LngLat.convert(place), this.#size());
    return { x, y };
  }

  /** The place on the earth at a point of the map. */
  unproject(point) { return new LngLat(...this.#engine.place(...pointOf(point), this.#size())); }

  #limitZoom(...limits) {
    const before = this.getZoom();
    this.#engine.limitZoom(...limits);
    const now = this.getZoom();
    return now === before ? this : this.setZoom(now);
  }

  #go(fly, options) {
    const trip = readTrip(fly, options, warn);
    // The page hears the end of one movement before the start of the next.
    this.stop();
    if (this.#isRemoved()) return this;
    const events = this.#engine.go(trip, this.#size());
    this.triggerRepaint();
    this.#changed(events);
    return this;
  }

  /** Goes to a place at once. */
  jumpTo({ center, zoom, ...rest }) {
    if (this.#isRemoved()) return this;
    for (const name of Object.keys(rest)) warn(`${name} in jumpTo`);
    const events = this.#engine.jump(center && LngLat.convert(center), zoom);
    this.triggerRepaint();
    this.#changed(events);
    return this;
  }
}
