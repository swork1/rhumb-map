// The calls of a page that move a map, or ask where it looks. How it moves is worked out in `pkg/view` and `pkg/camera`.

import { Evented } from "./events.js";
import { anglesOf, FreeCameraOptions, MercatorCoordinate } from "./free_camera.js";
import { LngLat } from "./lng_lat.js";
import { LngLatBounds } from "./lng_lat_bounds.js";
import { Point, pointOf } from "./point.js";
import { readBox, readFit, readPadding, readTrip } from "./trip.js";

/** Names something that is not supported yet. */
export const warn = (what) => console.warn(`Rhumb Map: not supported yet: ${what}`);

const copyOf = (area) => new LngLatBounds(LngLatBounds.convert(area).toArray());

/** What a `Map` can do with its place. The last thing that a call here takes can be an object: its fields are then in the events of the movement. */
export class Moves extends Evented {
  #engine;
  #size;
  #changed;
  #isRemoved;
  #area = null; // what `setMaxBounds` was given
  #copies = true;
  #calms; // whether the map moves less for people who ask their computer for that
  #snap; // how close to north is as good as north, in degrees
  #zoomSnap = 0;
  #zoomSnapOffset = 0;
  #reduceMotion; // true or false to override the computer, or undefined to follow it
  #constrain = null; // limits where the map can look
  #update = null; // adjusts where the map looks before it is shown
  #warned = false;

  /** `size` gives the size of the map in pixels of the page, and `changed` gets the names of what happened, and what the page adds to the
   *  events of a movement that starts. */
  constructor(engine, { size, changed, isRemoved, snap, maxBounds, copies = true, calms = true, zoomSnap = 0, zoomSnapOffset = 0, rotateSpeed = 0.8, pitchSpeed = -0.5, reduceMotion, transformConstrain, transformCameraUpdate }) {
    super();
    this.#engine = engine;
    this.#size = size;
    this.#changed = changed;
    this.#isRemoved = isRemoved;
    this.#snap = snap;
    this.#calms = calms;
    this.#area = maxBounds ? copyOf(maxBounds) : null;
    this.#copies = copies;
    this.#reduceMotion = reduceMotion === undefined || reduceMotion === null ? undefined : Boolean(reduceMotion);
    if (!Number.isFinite(zoomSnap) || zoomSnap < 0) throw new Error("zoomSnap must be a finite number greater than or equal to 0");
    if (!Number.isFinite(zoomSnapOffset)) throw new Error("zoomSnapOffset must be a finite number");
    this.#zoomSnap = zoomSnap;
    this.#zoomSnapOffset = zoomSnapOffset;
    this.#engine.setZoomSnap(zoomSnap);
    this.#engine.setZoomSnapOffset(zoomSnapOffset);
    if (!Number.isFinite(rotateSpeed)) throw new Error("rotateSpeed must be a finite number");
    if (!Number.isFinite(pitchSpeed)) throw new Error("pitchSpeed must be a finite number");
    this.#engine.setSpeeds(rotateSpeed, pitchSpeed);
    if (this.#reduceMotion === true) this.#engine.setInertia(false);
    if (transformConstrain != null && typeof transformConstrain !== "function") throw new Error("transformConstrain must be a function or null");
    if (transformCameraUpdate != null && typeof transformCameraUpdate !== "function") throw new Error("transformCameraUpdate must be a function or null");
    this.#constrain = transformConstrain ?? null;
    this.#update = transformCameraUpdate ?? null;
    this.#limitPlace();
  }

  getCenter() { return new LngLat(...this.#engine.where(this.#size()).slice(0, 2)); }
  getZoom() { return this.#engine.where(this.#size())[2]; }
  getMinZoom() { return this.#engine.where(this.#size())[3]; }
  getMaxZoom() { return this.#engine.where(this.#size())[4]; }
  setMinZoom(zoom) { return this.#limit(() => this.#engine.limitZoom(zoom ?? -2, undefined)); }
  setMaxZoom(zoom) { return this.#limit(() => this.#engine.limitZoom(undefined, zoom ?? 22)); }
  getZoomSnap() { return this.#zoomSnap; }
  setZoomSnap(snap) {
    if (!Number.isFinite(snap) || snap < 0) throw new Error("zoomSnap must be a finite number greater than or equal to 0");
    this.#zoomSnap = snap;
    if (!this.#isRemoved()) this.#engine.setZoomSnap(snap);
    return this;
  }
  getZoomSnapOffset() { return this.#zoomSnapOffset; }
  setZoomSnapOffset(offset) {
    if (!Number.isFinite(offset)) throw new Error("zoomSnapOffset must be a finite number");
    this.#zoomSnapOffset = offset;
    if (!this.#isRemoved()) this.#engine.setZoomSnapOffset(offset);
    return this;
  }
  setTransformConstrain(fn) {
    if (fn != null && typeof fn !== "function") throw new Error("transformConstrain must be a function or null");
    this.#constrain = fn ?? null;
    return this;
  }
  setTransformCameraUpdate(fn) {
    if (fn != null && typeof fn !== "function") throw new Error("transformCameraUpdate must be a function or null");
    this.#update = fn ?? null;
    return this;
  }

  /** The area that the map stays in, or `null`. */
  getMaxBounds() { return this.#area && copyOf(this.#area); }
  setMaxBounds(area) {
    this.#area = area ? copyOf(area) : null;
    return this.#limit(() => this.#limitPlace(this.#size()));
  }

  /** Whether the world is drawn again beside itself. */
  getRenderWorldCopies() { return this.#copies; }
  setRenderWorldCopies(copies) {
    this.#copies = copies ?? true;
    return this.#limit(() => this.#limitPlace(this.#size()));
  }

  /** Which way is up on the screen: from -180 to 180 degrees, clockwise from north. */
  getBearing() { return this.#engine.where(this.#size())[6]; }
  /** How far the map is tilted, in degrees. */
  getPitch() { return this.#engine.where(this.#size())[7]; }
  getMinPitch() { return this.#engine.where(this.#size())[8]; }
  getMaxPitch() { return this.#engine.where(this.#size())[9]; }
  setMinPitch(pitch) { return this.#limit(() => this.#engine.limitPitch(pitch ?? 0, undefined)); }
  setMaxPitch(pitch) { return this.#limit(() => this.#engine.limitPitch(undefined, pitch ?? 60)); }
  /** How far the screen is rolled around its middle, in degrees. */
  getRoll() { return this.#engine.where(this.#size())[19]; }
  setRoll(roll, data) { return this.jumpTo({ roll }, data); }

  /** Moves smoothly. `web/trip.js` lists the options. */
  easeTo(options, data) { return this.#go(false, options, data); }
  /** Zooms out, goes there, and zooms in again. */
  flyTo(options, data) { return this.#go(true, options, data); }
  panTo(center, options, data) { return this.easeTo({ ...options, center }, data); }
  zoomTo(zoom, options, data) { return this.easeTo({ ...options, zoom }, data); }
  /** Another call before the map is there goes on from where it was going. */
  zoomIn(options, data) { return this.zoomTo(this.#engine.stepZoom(1, this.#size()), options, data); }
  zoomOut(options, data) { return this.zoomTo(this.#engine.stepZoom(-1, this.#size()), options, data); }
  _stepZoom(steps) { return this.#engine.stepZoom(steps, this.#size()); }

  /** Turns smoothly, until this direction is on top. */
  rotateTo(bearing, options, data) { return this.easeTo({ ...options, bearing }, data); }
  /** The same, and the map lies flat again. */
  resetNorthPitch(options, data) { return this.easeTo({ duration: 1000, ...options, bearing: 0, pitch: 0, roll: 0 }, data); }
  resetNorth(options, data) { return this.rotateTo(0, { duration: 1000, ...options }, data); }
  /** Puts north on top if that is close. */
  snapToNorth(options, data) { return Math.abs(this.getBearing()) < this.#snap ? this.resetNorth(options, data) : this; }

  /** Shows what is so many pixels to the right and down. */
  panBy(by, options, data) {
    const [right, down] = pointOf(by);
    return this.panTo(this.getCenter(), { ...options, offset: [-right, -down] }, data);
  }

  /** Goes to where all of an area can be seen. */
  fitBounds(area, { linear = false, padding, offset, maxZoom, bearing, pitch, ...rest } = {}, data) {
    const camera = this.cameraForBounds(area, { padding, offset, maxZoom, bearing, pitch: pitch ?? this.getPitch() });
    return camera ? this.#go(!linear, { ...rest, ...camera, pitch }, data) : this;
  }

  /** The same for a box on the screen, with two of its corners. */
  fitScreenCoordinates(from, to, bearing, { linear = false, padding, offset, maxZoom, pitch, ...rest } = {}, data) {
    const [a, b] = [from, to].map((point) => this.unproject(point));
    const found = this.#engine.fit(readBox(a, b, { padding, offset, maxZoom, bearing, pitch: pitch ?? this.getPitch() }), this.#size());
    return found ? this.#go(!linear, { ...rest, center: [found[0], found[1]], zoom: found[2], bearing, pitch }, data) : this;
  }

  /** The `{ center, zoom, bearing, pitch }` to see all of an area, or `undefined` when the padding leaves no room for it. */
  cameraForBounds(area, options) {
    const found = this.#engine.fit(readFit(area, options), this.#size());
    if (found) return { center: new LngLat(found[0], found[1]), zoom: found[2], bearing: options?.bearing ?? 0, ...(options?.pitch === undefined ? {} : { pitch: options.pitch }) };
    console.warn("Rhumb Map: the padding leaves no room for the area");
  }

  /** The area that can be seen. On a turned map, that is a larger one around it. */
  getBounds() {
    const { width, height } = this.#size();
    return [[0, 0], [width, 0], [0, height], [width, height]].reduce((all, corner) => all.extend(this.unproject(corner)), new LngLatBounds());
  }

  /** The map stays where it is now. */
  stop() {
    if (!this.#isRemoved()) this.#changed(this.#engine.stop());
    return this;
  }

  setCenter(center, data) { return this.jumpTo({ center }, data); }
  setZoom(zoom, data) { return this.jumpTo({ zoom }, data); }
  setBearing(bearing, data) { return this.jumpTo({ bearing }, data); }
  setPitch(pitch, data) { return this.jumpTo({ pitch }, data); }

  /** How many degrees the map shows from top to bottom, between 0.1 and 150. It only matters when the map is tilted. */
  getVerticalFieldOfView() { return this.#engine.where(this.#size())[14]; }
  /** How many degrees the map shows from left to right. */
  getHorizontalFieldOfView() { const { width, height } = this.#size(); return height > 0 ? Math.atan(Math.tan(this.getVerticalFieldOfView() * Math.PI / 360) * width / height) * 360 / Math.PI : 0; }
  /** How high the ground is where the camera looks, in meters as it is drawn. */
  getCameraTargetElevation() { return this.#engine.where(this.#size())[18]; }
  /** How high the middle of the screen is drawn, in meters above sea level. */
  getCenterElevation() { return this.#engine.where(this.#size())[18]; }
  setCenterElevation(elevation, data) { return this.jumpTo({ elevation }, data); }
  /** Whether the middle of the screen follows the ground. */
  getCenterClampedToGround() { return this.#engine.where(this.#size())[20] === 1; }
  setCenterClampedToGround(on) { if (!this.#isRemoved()) this.#engine.setCenterClamped(on); }
  setVerticalFieldOfView(angle, data) {
    if (this.#isRemoved()) return this;
    const before = this.getVerticalFieldOfView();
    this.#engine.setSight(angle ?? NaN);
    if (Math.abs(this.getVerticalFieldOfView() - before) < 1e-9) return this;
    this.triggerRepaint();
    this.#changed(["movestart", "move", "moveend"], data);
    return this;
  }

  /** Where the camera is and where it looks, for a page that changes that and gives it back. */
  getFreeCameraOptions() {
    const [bearing, pitch] = this.#engine.where(this.#size()).slice(6, 8);
    const camera = new FreeCameraOptions(this.#eye(), null, (place) => this.queryTerrainElevation(place));
    camera.setPitchBearing(pitch, bearing);
    return camera;
  }
  setFreeCameraOptions({ position, orientation }, data) {
    if (this.#isRemoved()) return this;
    const [pitch, bearing] = orientation ? anglesOf(orientation) : [this.getPitch(), this.getBearing()];
    const events = this.#engine.putEye(position ?? this.#eye(), bearing, pitch, this.#size());
    this.triggerRepaint();
    this.#changed(events, data);
    return this;
  }
  /** The center, zoom, bearing and pitch of a camera at one place looking at another. */
  calculateCameraOptionsFromTo(from, fromHeight, to, toHeight) {
    const found = this.#engine.cameraFromTo(LngLat.convert(from), fromHeight, LngLat.convert(to), toHeight, this.#size());
    if (!found) throw new Error("cannot calculate camera options when from and to are the same point");
    return { center: new LngLat(found[0], found[1]), zoom: found[2], bearing: found[3], pitch: found[4] };
  }
  #eye() { return new MercatorCoordinate(...this.#engine.where(this.#size()).slice(15, 18)); }

  /** Room that stays free at the edges, for what the page puts there: one number, or `{ top, right, bottom, left }`. The place that the map looks at
   *  is in the middle of the rest, and it turns around that. */
  setPadding(padding, data) { return this.jumpTo({ padding }, data); }
  getPadding() {
    const [top, right, bottom, left] = this.#edges();
    return { top, right, bottom, left };
  }

  #edges() { return this.#engine.where(this.#size()).slice(10, 14); }

  /** In pixels of the page. Asking the browser takes long after something on the page moved, so markers ask here. */
  _width() { return this.#size().width; }

  /** Where a place on the earth is on the map, in pixels of the page. */
  project(place) {
    const [x, y] = this.#engine.point(LngLat.convert(place), this.#size());
    return new Point(x, y);
  }

  /** The place on the earth at a point of the map. */
  unproject(point) { return new LngLat(...this.#engine.place(...pointOf(point), this.#size())); }
  /** Whether a point of the screen shows ground and not sky. */
  isPointOnSurface(point) { return !this.#isRemoved() && this.#engine.onSurface(...pointOf(point), this.#size()); }
  /** Whether higher ground hides what is drawn so many pixels above a place. */
  _covered(place, higher) { return !this.#isRemoved() && this.#engine.covered(LngLat.convert(place), higher, this.#size()); }

  #limitPlace(size) { this.#engine.limitPlace(this.#area?.toArray().flat(), this.#copies, size); }

  /** Sets a limit, and goes to where it moves the map. */
  #limit(set) {
    const before = this.#engine.where(this.#size());
    set();
    const now = this.#engine.where(this.#size());
    const [lng, lat, zoom, , , , , pitch] = now;
    const moved = (...parts) => parts.some((i) => Math.abs(now[i] - before[i]) > 1e-9);
    if (moved(0, 1, 2, 7)) return this.jumpTo({ center: moved(0, 1) ? [lng, lat] : undefined, zoom: moved(2) ? zoom : undefined, pitch: moved(7) ? pitch : undefined });
    this.triggerRepaint();
    return this;
  }

  #calm() { return this.#reduceMotion ?? (this.#calms && matchMedia("(prefers-reduced-motion: reduce)").matches); }

  #constrainTo(place, zoom) {
    const got = this.#constrain(place, zoom);
    if (got && typeof got === "object" && Number.isFinite(got.zoom)) {
      try { return { center: LngLat.convert(got.center), zoom: got.zoom }; } catch { /* said below */ }
    }
    if (!this.#warned) console.warn("Rhumb Map: transformConstrain must return a center and a zoom");
    this.#warned = true;
    return { center: place, zoom };
  }

  #join(events, more) {
    for (const type of more) if (events.at(-1) !== type) events.push(type);
    return events;
  }

  #updated(events, size = this.#size()) {
    if (!this.#update) return events;
    const at = this.#engine.where(size);
    const got = this.#update({ center: new LngLat(at[0], at[1]), zoom: at[2], bearing: at[6], pitch: at[7], roll: at[18], elevation: at[17] });
    if (!got || typeof got !== "object") return events;
    const number = (value) => (typeof value === "number" && Number.isFinite(value) ? value : NaN);
    let center;
    try { if (got.center !== undefined) center = LngLat.convert(got.center); } catch { center = undefined; }
    return this.#join(events, this.#engine.adjust(center, number(got.zoom), number(got.bearing), number(got.pitch), number(got.roll), number(got.elevation)));
  }

  _turned(events, size) {
    if (!this.#constrain && !this.#update) return events;
    if (!["move", "zoom", "rotate", "pitch", "roll"].some((type) => events.includes(type))) return events;
    if (this.#constrain) {
      const at = this.#engine.where(size);
      const fixed = this.#constrainTo(new LngLat(at[0], at[1]), at[2]);
      if (fixed.center.lng !== at[0] || fixed.center.lat !== at[1] || Math.abs(fixed.zoom - at[2]) > 1e-9) {
        this.#join(events, this.#engine.adjust(fixed.center, fixed.zoom));
      }
    }
    return this.#updated(events, size);
  }

  #go(fly, options, data) {
    let given = options;
    if (this.#constrain) {
      const at = this.#engine.where(this.#size());
      const place = options.center && LngLat.convert(options.center);
      const fixed = this.#constrainTo(place ?? new LngLat(at[0], at[1]), options.zoom ?? at[2]);
      const center = place || fixed.center.lng !== at[0] || fixed.center.lat !== at[1] ? fixed.center : options.center;
      const zoom = options.zoom !== undefined || Math.abs(fixed.zoom - at[2]) > 1e-9 ? fixed.zoom : options.zoom;
      given = { ...options, center, zoom };
    }
    const trip = readTrip(fly, given, this.#edges(), warn, this.#calm());
    // The page hears the end of one movement before the start of the next.
    this.stop();
    if (this.#isRemoved()) return this;
    let events = this.#engine.go(trip, this.#size());
    if (this.#update) events = this.#updated(events);
    this.triggerRepaint();
    this.#changed(events, data);
    return this;
  }

  /** Goes to a place at once. */
  jumpTo({ center, zoom, bearing, pitch, roll, elevation, padding, ...rest }, data) {
    if (this.#isRemoved()) return this;
    for (const name of Object.keys(rest)) warn(`${name} in jumpTo`);
    if (padding !== undefined) this.#engine.pad(readPadding(padding, this.#edges()));
    let place = center && LngLat.convert(center);
    let nextZoom = zoom;
    if (this.#constrain) {
      const at = this.#engine.where(this.#size());
      const fixed = this.#constrainTo(place ?? new LngLat(at[0], at[1]), zoom ?? at[2]);
      if (place || fixed.center.lng !== at[0] || fixed.center.lat !== at[1]) place = fixed.center;
      if (zoom !== undefined || Math.abs(fixed.zoom - at[2]) > 1e-9) nextZoom = fixed.zoom;
    }
    let events = this.#engine.jump(place, nextZoom, bearing, pitch, roll, elevation);
    if (this.#update) events = this.#updated(events);
    this.triggerRepaint();
    this.#changed(events, data);
    return this;
  }
}
