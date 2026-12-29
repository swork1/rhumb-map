// The keys that move a map: arrows, and with Shift they turn and tilt it. Plus and minus zoom, with Shift by two.

import { Switch } from "./switch.js";

const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
const [PAN, TURN, TILT] = [100, 15, 10]; // pixels, degrees and degrees

export class Keyboard extends Switch {
  #turn = new Switch(true);

  /** Only keys that are pressed on `canvas` count, not those in a popup or a marker. */
  constructor(on, map, canvas, signal) {
    super(on);
    canvas.addEventListener("keydown", (event) => {
      const trip = this.isEnabled() && this.#read(event, map);
      if (trip) map.easeTo({ duration: 300, easing: (part) => part * (2 - part), ...trip }, { originalEvent: event });
    }, { signal });
  }

  enableRotation() { this.#turn.enable(); }
  disableRotation() { this.#turn.disable(); }
  isRotationEnabled() { return this.#turn.isEnabled(); }

  #read(event, map) {
    const { key, shiftKey } = event;
    if (event.altKey || event.ctrlKey || event.metaKey) return undefined;
    const closer = "=+".includes(key) ? 1 : "-_".includes(key) ? -1 : 0;
    if (closer) return { zoom: Math.round(map.getZoom()) + closer * (shiftKey ? 2 : 1) };
    if (!(key in ARROWS)) return undefined;
    const [right, down] = ARROWS[key];
    if (shiftKey) return this.#turn.isEnabled() ? { bearing: map.getBearing() + TURN * right, pitch: map.getPitch() - TILT * down } : undefined;
    event.preventDefault(); // Or the page scrolls.
    return { center: map.getCenter(), offset: [-PAN * right, -PAN * down] };
  }
}
