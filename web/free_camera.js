// The camera as a place above the ground and a direction, for pages that move it themselves.

import { LngLat } from "./lng_lat.js";

const AROUND = 40030228.884; // the length of the equator in meters, as in `pkg/camera/relief.blood`
const degrees = (angle) => (angle * 180) / Math.PI;
const radians = (angle) => (angle * Math.PI) / 180;

/** A place on the square map of the world: from 0 to 1 to the east and to the south, and as far up, in the same measure. */
export class MercatorCoordinate {
  constructor(x, y, z = 0) { [this.x, this.y, this.z] = [Number(x), Number(y), Number(z)]; }

  static fromLngLat(place, altitude = 0) {
    const { lng, lat } = LngLat.convert(place);
    const at = new MercatorCoordinate(lng / 360 + 0.5, 0.5 - Math.atanh(Math.sin(radians(lat))) / (2 * Math.PI));
    at.z = altitude * at.meterInMercatorCoordinateUnits();
    return at;
  }

  toLngLat() { return new LngLat((this.x - 0.5) * 360, degrees(Math.atan(Math.sinh(Math.PI * (1 - 2 * this.y))))); }
  toAltitude() { return this.z / this.meterInMercatorCoordinateUnits(); }
  meterInMercatorCoordinateUnits() { return Math.cosh(Math.PI * (1 - 2 * this.y)) / AROUND; }
}

/** `position` is a `MercatorCoordinate`, and `orientation` a quaternion `[x, y, z, w]`. Without a turn, the camera looks straight down with north
 *  on top. What is `null` stays as it is. */
export class FreeCameraOptions {
  #height;

  /** `height` tells how high the ground is at a place, in meters. */
  constructor(position = null, orientation = null, height = () => 0) {
    this.position = position;
    this.orientation = orientation;
    this.#height = height;
  }

  /** Turns the camera to a place on the ground. Seen from straight above, `up` is the way that is on top. */
  lookAtPoint(place, up = [0, -1, 0]) {
    if (!this.position) return;
    const { lng, lat } = LngLat.convert(place);
    const to = MercatorCoordinate.fromLngLat([lng, lat], this.#height([lng, lat]) ?? 0);
    const [east, south, down] = [to.x - this.position.x, to.y - this.position.y, this.position.z - to.z];
    const [x, y] = east || south ? [east, south] : up;
    this.setPitchBearing(degrees(Math.atan2(Math.hypot(east, south), down)), degrees(Math.atan2(x, -y)));
  }

  setPitchBearing(pitch, bearing) {
    const [tilt, turn] = [radians(pitch) / 2, radians(bearing) / 2];
    this.orientation = [-Math.sin(tilt) * Math.cos(turn), -Math.sin(tilt) * Math.sin(turn), Math.cos(tilt) * Math.sin(turn), Math.cos(tilt) * Math.cos(turn)];
  }
}

/** The pitch and the bearing of a quaternion, in degrees. */
export function anglesOf([x, y, z, w]) { return [degrees(2 * Math.atan2(Math.hypot(x, y), Math.hypot(z, w))), degrees(2 * Math.atan2(z, w))]; }
