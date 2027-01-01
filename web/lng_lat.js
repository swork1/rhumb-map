// A place on the earth, in degrees: how far east, and how far north.

import { LngLatBounds } from "./lng_lat_bounds.js";

const EARTH = 6371008.8; // its average radius, in meters
const radians = (degrees) => (degrees * Math.PI) / 180;

/** Brings a longitude into -180..180, with 180 for -180. */
export function wrapLng(lng) {
  const wrapped = (((lng + 180) % 360) + 360) % 360 - 180;
  return wrapped === -180 ? 180 : wrapped;
}

export class LngLat {
  constructor(lng, lat) {
    this.lng = Number(lng);
    this.lat = Number(lat);
    if (!Number.isFinite(this.lng) || !(Math.abs(this.lat) <= 90)) throw new Error(`this is not a place on the earth: ${lng}, ${lat}`);
  }

  /** From any of the ways that a page can say it: `[lng, lat]`, `{ lng, lat }` or `{ lon, lat }`. */
  static convert(place) {
    if (place instanceof LngLat) return place;
    return Array.isArray(place) ? new LngLat(...place) : new LngLat(place?.lng ?? place?.lon, place?.lat);
  }

  /** How far it is along the ground, in meters. */
  distanceTo(other) {
    const across = Math.sin(radians(other.lng - this.lng) / 2);
    const along = Math.sin(radians(other.lat - this.lat) / 2);
    const part = along ** 2 + Math.cos(radians(this.lat)) * Math.cos(radians(other.lat)) * across ** 2;
    return 2 * EARTH * Math.asin(Math.min(1, Math.sqrt(part)));
  }

  /** A new place with the longitude between -180 and 180. Exactly -180 becomes 180. */
  wrap() { return new LngLat(wrapLng(this.lng), this.lat); }

  /** The area with everything that is so many meters away, or less. */
  toBounds(meters = 0) {
    const up = (meters / EARTH) * (180 / Math.PI);
    const across = Math.min(180, up / Math.max(Math.cos(radians(this.lat)), 1e-9));
    return new LngLatBounds([this.lng - across, Math.max(-90, this.lat - up)], [this.lng + across, Math.min(90, this.lat + up)]);
  }

  toArray() { return [this.lng, this.lat]; }
  toString() { return `LngLat(${this.lng}, ${this.lat})`; }
}
