// The keys that move a map: arrows, and with Shift they turn and tilt it. Plus and minus zoom, with Shift by two.

import { pageMath } from "./engine.js";
import { Switch } from "./switch.js";

const KEYS = ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "=", "+", "-", "_"];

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
    if (event.altKey || event.ctrlKey || event.metaKey) return undefined;
    const code = KEYS.indexOf(event.key);
    if (code < 0) return undefined;
    const flags = (this.isPanEnabled() && 1) | (this.isZoomEnabled() && 2) | (this.isBearingEnabled() && 4) | (this.isPitchEnabled() && 8);
    const [kind, first, second] = pageMath(9, [code, event.shiftKey ? 1 : 0, flags, map.getZoom(), map.getBearing(), map.getPitch()], 3);
    if (kind === 1) return { zoom: first };
    if (kind === 2) return { bearing: first, pitch: second };
    if (kind === 3) { event.preventDefault(); return { center: map.getCenter(), offset: [first, second] }; }
  }
}
