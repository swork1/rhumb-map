// Places on the earth and on the screen.

/** A point on the screen, in pixels of the page. */
export class Point {
  constructor(x: number, y: number);
  x: number;
  y: number;
  /** From a `Point`, `[x, y]` or `{ x, y }`. */
  static convert(a: Point | [number, number] | { x: number; y: number }): Point;
  clone(): Point;
  add(p: Point): Point;
  sub(p: Point): Point;
  mult(k: number): Point;
  div(k: number): Point;
  multByPoint(p: Point): Point;
  divByPoint(p: Point): Point;
  rotate(angle: number): Point;
  rotateAround(angle: number, p: Point): Point;
  matMult(m: [number, number, number, number]): Point;
  unit(): Point;
  perp(): Point;
  round(): Point;
  mag(): number;
  equals(p: Point): boolean;
  dist(p: Point): number;
  distSqr(p: Point): number;
  angle(): number;
  angleTo(p: Point): number;
  angleWith(p: Point): number;
  angleWithSep(x: number, y: number): number;
}
export type PointLike = Point | [number, number] | { x: number; y: number };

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
  /** A new place with the longitude between -180 and 180. Exactly -180 becomes 180. */
  wrap(): LngLat;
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
  static fromLngLat(center: LngLatLike, radius?: number): LngLatBounds;
  setNorthEast(place: LngLatLike): this;
  setSouthWest(place: LngLatLike): this;
  /** Makes it large enough for a place or another area too. */
  extend(more: LngLatLike | LngLatBoundsLike): this;
  contains(place: LngLatLike): boolean;
  /** Whether the two areas share any point, also across the 180th meridian. */
  intersects(other: LngLatBoundsLike): boolean;
  /** A new area with its east moved by 360 when it crosses the 180th meridian. */
  adjustAntiMeridian(): LngLatBounds;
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
export interface LngLatBounds { readonly _sw: LngLat; readonly _ne: LngLat }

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
