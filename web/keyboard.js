// The keys that move a map: arrows, and with Shift they turn and tilt it. Plus and minus zoom, with Shift by two.

import { Switch } from "./switch.js";

const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
const [PAN, TURN, TILT] = [100, 15, 10]; // pixels, degrees and degrees

export class Keyboard extends Switch {
  #parts = { Pan: new Switch(true), Zoom: new Switch(true), Bearing: new Switch(true), Pitch: new Switch(true) };
  #going = false;

  /** Only keys that are pressed on `canvas` count, not those in a popup or a marker. */
  constructor(on, map, canvas, signal) {
    super(on);
    this.withParts(this.#parts);
    map.on("moveend", () => { this.#going = false; });
    canvas.addEventListener("keydown", (event) => {
      const trip = this.isEnabled() && this.#read(event, map);
      if (!trip) return;
      map.easeTo({ duration: 300, easing: (part) => part * (2 - part), ...trip }, { originalEvent: event });
      this.#going = true;
    }, { signal });
  }

  isActive() { return this.#going; }

  /** Turning and tilting together. */
  enableRotation() { this.enableBearing(); this.enablePitch(); }
  disableRotation() { this.disableBearing(); this.disablePitch(); }
  isRotationEnabled() { return this.isBearingEnabled() && this.isPitchEnabled(); }

  #read(event, map) {
    const { key, shiftKey } = event;
    if (event.altKey || event.ctrlKey || event.metaKey) return undefined;
    const closer = "=+".includes(key) ? 1 : "-_".includes(key) ? -1 : 0;
    if (closer && !this.isZoomEnabled()) return undefined;
    if (closer) return { zoom: Math.round(map.getZoom()) + closer * (shiftKey ? 2 : 1) };
    if (!(key in ARROWS)) return undefined;
    const [right, down] = ARROWS[key];
    const isOn = shiftKey ? (right ? this.isBearingEnabled() : this.isPitchEnabled()) : this.isPanEnabled();
    if (!isOn) return undefined;
    if (shiftKey) return { bearing: map.getBearing() + TURN * right, pitch: map.getPitch() - TILT * down };
    event.preventDefault(); // Or the page scrolls.
    return { center: map.getCenter(), offset: [-PAN * right, -PAN * down] };
  }
}
