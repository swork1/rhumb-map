// Reads what a page says about a movement of the map, for `pkg/view/trip.blood` and `pkg/camera/fit.blood`.

import { LngLat } from "./lng_lat.js";
import { LngLatBounds } from "./lng_lat_bounds.js";
import { pointOf } from "./point.js";

const KNOWN = ["center", "zoom", "bearing", "pitch", "roll", "elevation", "offset", "around", "duration", "maxDuration", "easing", "animate", "essential", "curve", "speed", "screenSpeed", "minZoom",
  "linear", "maxZoom", "padding"];
const STEPS = 100; // of an own easing

/** Room at the edges as `[top, right, bottom, left]`. `padding` is one number for all, or has some of them. The others stay as in `now`. */
export function readPadding(padding, now = [0, 0, 0, 0]) {
  if (typeof padding === "number") return [padding, padding, padding, padding];
  return ["top", "right", "bottom", "left"].map((side, i) => padding[side] ?? now[i]);
}

/** Samples an easing callback into 101 values from 0 to 1, or returns an empty array. */
export const sampleEasing = (easing) => easing ? Array.from({ length: STEPS + 1 }, (_, i) => easing(i / STEPS)) : [];

/** Each option that is not supported goes to `warn`. `edges` is the room that the map keeps free now. */
export function readTrip(fly, options, edges, warn, calm) {
  for (const [name, value] of Object.entries(options)) {
    if (!KNOWN.includes(name) && value !== undefined) warn(`${name} in ${fly ? "flyTo" : "easeTo"}`);
  }
  const { center, zoom, bearing, pitch, roll, elevation, offset = [0, 0], around, duration, maxDuration, easing, animate = true, essential = false, curve = 1.42, speed = 1.2, screenSpeed, minZoom, padding } = options;
  const [right, down] = pointOf(offset);
  const place = center && LngLat.convert(center);
  const middle = around && LngLat.convert(around);
  const still = !animate || (!essential && (calm ?? matchMedia("(prefers-reduced-motion: reduce)").matches));
  return {
    fly, lng: place?.lng, lat: place?.lat, zoom, bearing, pitch, roll, elevation, padding: padding === undefined ? [] : readPadding(padding, edges), right, down, around_lng: middle?.lng, around_lat: middle?.lat,
    duration: still ? 0 : duration, duration_most: maxDuration, speed: screenSpeed ? screenSpeed / curve : speed, curve, peak: minZoom,
    easing: sampleEasing(easing),
  };
}

/** The numbers for `map_fit`. */
export function readFit(area, options) {
  const [[west, south], [east, north]] = LngLatBounds.convert(area).toArray();
  if (![west, south, east, north].every(Number.isFinite)) throw new Error("this area is empty");
  return fitNumbers([west, south, east, north], options, 0);
}

/** The same for a box on the screen that is turned with the map, with the places of two corners. */
export const readBox = (a, b, options) => fitNumbers([a.lng, a.lat, b.lng, b.lat], options, 1);

const fitNumbers = (edges, { padding = 0, offset = [0, 0], maxZoom = Infinity, bearing = 0, pitch = NaN } = {}, turned) =>
  [...edges, ...readPadding(padding), ...pointOf(offset), maxZoom, bearing, turned, pitch];
