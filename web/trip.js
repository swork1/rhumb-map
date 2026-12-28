// Reads what a page says about a movement of the map, for `pkg/view/trip.blood` and `pkg/camera/fit.blood`.

import { LngLat } from "./lng_lat.js";
import { LngLatBounds } from "./lng_lat_bounds.js";
import { pointOf } from "./point.js";

const KNOWN = ["center", "zoom", "bearing", "offset", "around", "duration", "maxDuration", "easing", "animate", "essential", "curve", "speed", "screenSpeed", "minZoom",
  "linear", "maxZoom"];
const STEPS = 100; // of an own easing

/** Each option that is not supported goes to `warn`. */
export function readTrip(fly, options, warn) {
  // The map lies flat, so this asks for nothing when it is 0.
  for (const [name, value] of Object.entries(options)) {
    if (!KNOWN.includes(name) && value !== undefined && !(name === "pitch" && value === 0)) warn(`${name} in ${fly ? "flyTo" : "easeTo"}`);
  }
  const { center, zoom, bearing, offset = [0, 0], around, duration, maxDuration, easing, animate = true, essential = false, curve = 1.42, speed = 1.2, screenSpeed, minZoom } = options;
  const [right, down] = pointOf(offset);
  const place = center && LngLat.convert(center);
  const middle = around && LngLat.convert(around);
  const still = !animate || (!essential && matchMedia("(prefers-reduced-motion: reduce)").matches);
  return {
    fly, lng: place?.lng, lat: place?.lat, zoom, bearing, right, down, around_lng: middle?.lng, around_lat: middle?.lat,
    duration: still ? 0 : duration, duration_most: maxDuration, speed: screenSpeed ? screenSpeed / curve : speed, curve, peak: minZoom,
    easing: easing ? Array.from({ length: STEPS + 1 }, (_, i) => easing(i / STEPS)) : [],
  };
}

/** The numbers for `map_fit`. */
export function readFit(area, { padding = 0, offset = [0, 0], maxZoom = Infinity, bearing = 0 } = {}) {
  const [[west, south], [east, north]] = LngLatBounds.convert(area).toArray();
  if (![west, south, east, north].every(Number.isFinite)) throw new Error("this area is empty");
  const { top = 0, right = 0, bottom = 0, left = 0 } = typeof padding === "number" ? { top: padding, right: padding, bottom: padding, left: padding } : padding;
  return [west, south, east, north, top, right, bottom, left, ...pointOf(offset), maxZoom, bearing];
}
