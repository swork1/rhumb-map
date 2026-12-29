// The camera as a place above the ground and a direction, for pages that move it themselves.

import { pageMath } from "./engine.js";
import { LngLat } from "./lng_lat.js";

/** A place on the square map of the world: from 0 to 1 to the east and to the south, and as far up, in the same measure. */
export class MercatorCoordinate {
  constructor(x, y, z = 0) { [this.x, this.y, this.z] = [Number(x), Number(y), Number(z)]; }

  static fromLngLat(place, altitude = 0) {
    const { lng, lat } = LngLat.convert(place);
    return new MercatorCoordinate(...pageMath(1, [lng, lat, altitude], 3));
  }

  toLngLat() { return new LngLat(...pageMath(2, [this.x, this.y], 2)); }
  toAltitude() { return this.z / this.meterInMercatorCoordinateUnits(); }
  meterInMercatorCoordinateUnits() { return pageMath(3, [this.y], 1)[0]; }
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
    this.orientation = pageMath(6, [this.position.x, this.position.y, this.position.z, lng, lat, this.#height([lng, lat]) ?? 0, up[0], up[1]], 4);
  }

  setPitchBearing(pitch, bearing) { this.orientation = pageMath(4, [pitch, bearing], 4); }
}

/** The pitch and the bearing of a quaternion, in degrees. */
export const anglesOf = (orientation) => pageMath(5, orientation, 2);
