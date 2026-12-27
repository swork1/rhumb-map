// A place on the earth, in degrees: how far east, and how far north.

const EARTH = 6371008.8; // its average radius, in meters
const radians = (degrees) => (degrees * Math.PI) / 180;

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

  toArray() { return [this.lng, this.lat]; }
  toString() { return `LngLat(${this.lng}, ${this.lat})`; }
}
