// A place on the earth, in degrees: how far east, and how far north.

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

  toArray() { return [this.lng, this.lat]; }
  toString() { return `LngLat(${this.lng}, ${this.lat})`; }
}
