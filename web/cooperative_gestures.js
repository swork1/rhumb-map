// Leaves the wheel and one finger to the page, so that people can scroll past the map. It says what moves the map instead.

import { element } from "./element.js";
import { Switch } from "./switch.js";

const SHOWN = 800; // milliseconds after the last try
const IS_MAC = navigator.userAgent.includes("Mac");
/** The key that people hold to zoom with the wheel, and the name of the words about it. */
const [ZOOM_KEY, ZOOM_WORDS] = IS_MAC ? ["metaKey", "ScrollZoomBlocker.CmdMessage"] : ["ctrlKey", "ScrollZoomBlocker.CtrlMessage"];

export class CooperativeGestures extends Switch {
  #map;
  #holder;
  #screen;
  #hides;

  constructor(on, map, holder, signal) {
    super(on);
    [this.#map, this.#holder] = [map, holder];
    this.listen(() => this.#leave());
    document.addEventListener("fullscreenchange", () => this.#leave(), { signal });
    signal.addEventListener("abort", () => clearTimeout(this.#hides));
    // The browser scrolls with one finger, but must leave two of them to the map.
    holder.addEventListener("touchmove", (event) => {
      if (!this.isNeeded()) return;
      if (event.touches.length > 1) { if (event.cancelable) event.preventDefault(); }
      else if (map.dragPan.isEnabled()) this.#say("touch_pan", "mapboxgl-touch-pan-blocker", "TouchPanBlocker.Message", event);
    }, { signal, passive: false });
  }

  /** Whether the page wants this, and there is something of it around the map. */
  isNeeded() { return this.isEnabled() && !document.fullscreenElement; }

  /** Whether the wheel may zoom the map. Browsers tell a pinch on a touchpad as a wheel with the control key. */
  letsWheel(event) {
    if (!this.isNeeded() || event.ctrlKey || event[ZOOM_KEY]) return true;
    this.#say("wheel_zoom", "mapboxgl-scroll-zoom-blocker", ZOOM_WORDS, event);
    return false;
  }

  #leave() {
    this.#holder.style.touchAction = this.isNeeded() ? "pan-x pan-y" : "none";
    if (!this.isNeeded()) this.#screen?.classList.remove("mapboxgl-show");
  }

  #say(gestureType, name, words, originalEvent) {
    this.#screen ??= element("div", "", this.#holder);
    this.#screen.className = `mapboxgl-gesture-blocker ${name} mapboxgl-show`;
    this.#screen.textContent = this.#map._getUIString(words);
    clearTimeout(this.#hides);
    this.#hides = setTimeout(() => this.#screen.classList.remove("mapboxgl-show"), SHOWN);
    this.#map.fire("cooperativegestureprevented", { gestureType, originalEvent });
  }
}
