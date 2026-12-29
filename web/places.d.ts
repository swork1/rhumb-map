// Places on the earth and on the screen.

/** A point on the screen, in pixels of the page. */
export interface Point { x: number; y: number }
export type PointLike = Point | [number, number];

export type LngLatLike = LngLat | [number, number] | { lng: number; lat: number } | { lon: number; lat: number };
/** Two corners, southwest and northeast, or `[west, south, east, north]`. */
export type LngLatBoundsLike = LngLatBounds | [LngLatLike, LngLatLike] | [number, number, number, number];

/** A place on the earth, in degrees: how far east, and how far north. */
export class LngLat {
  constructor(lng: number, lat: number);
  static convert(place: LngLatLike): LngLat;
  lng: number;
  lat: number;
  /** How far it is along the ground, in meters. */
  distanceTo(other: LngLat): number;
  /** The area with everything that is so many meters away, or less. */
  toBounds(meters?: number): LngLatBounds;
  toArray(): [number, number];
  toString(): string;
}

/** An area between two corners, in degrees. */
export class LngLatBounds {
  constructor(southwest?: LngLatLike, northeast?: LngLatLike);
  constructor(corners: [LngLatLike, LngLatLike] | [number, number, number, number]);
  static convert(area: LngLatBoundsLike): LngLatBounds;
  /** Makes it large enough for a place or another area too. */
  extend(more: LngLatLike | LngLatBoundsLike): this;
  contains(place: LngLatLike): boolean;
  isEmpty(): boolean;
  getWest(): number;
  getSouth(): number;
  getEast(): number;
  getNorth(): number;
  getSouthWest(): LngLat;
  getSouthEast(): LngLat;
  getNorthWest(): LngLat;
  getNorthEast(): LngLat;
  getCenter(): LngLat;
  toArray(): [[number, number], [number, number]];
  toString(): string;
}

/** A place on the square map of the world: from 0 to 1 to the east and to the south, and as far up, in the same measure. */
export class MercatorCoordinate {
  constructor(x: number, y: number, z?: number);
  /** `altitude` is in meters. */
  static fromLngLat(place: LngLatLike, altitude?: number): MercatorCoordinate;
  x: number;
  y: number;
  z: number;
  toLngLat(): LngLat;
  toAltitude(): number;
  meterInMercatorCoordinateUnits(): number;
}

/** Where the camera is and where it looks. What is `null` stays as it is. */
export class FreeCameraOptions {
  constructor(position?: MercatorCoordinate | null, orientation?: [number, number, number, number] | null);
  position: MercatorCoordinate | null;
  /** A quaternion: `[x, y, z, w]`. */
  orientation: [number, number, number, number] | null;
  /** Turns the camera to a place on the ground. Seen from straight above, `up` is the way that is on top. */
  lookAtPoint(place: LngLatLike, up?: [number, number, number]): void;
  setPitchBearing(pitch: number, bearing: number): void;
}
