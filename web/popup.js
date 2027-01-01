// A box with text of the page, that points at a place on the map. `rhumb-map.css` has its looks.

import { element } from "./element.js";
import { Evented, listen } from "./events.js";
import { LngLat } from "./lng_lat.js";
import { ANCHORS, classes, locate, moveTo } from "./placing.js";
import { pointOf } from "./point.js";

const OPTIONS = { closeButton: true, closeOnClick: true, closeOnMove: false, focusAfterOpen: true, anchor: undefined, offset: undefined, className: "",
  maxWidth: "240px", subpixelPositioning: false };
const CAN_FOCUS = "a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex='-1'])";

export class Popup extends Evented {
  #options;
  #map;
  #place;
  #tracks = false; // it follows the mouse
  #box = element("div", "mapboxgl-popup");
  #content;
  #unlisten;

  constructor(options = {}) {
    super();
    this.#options = { ...OPTIONS, ...options };
    for (const name of Object.keys(options)) if (!(name in OPTIONS)) console.warn(`Rhumb Map: not supported yet: the option "${name}" of a popup`);
    if (this.#options.anchor && !Object.hasOwn(ANCHORS, this.#options.anchor)) throw new Error(`a popup has no anchor "${this.#options.anchor}"`);
    element("div", "mapboxgl-popup-tip", this.#box);
    this.#content = element("div", "mapboxgl-popup-content", this.#box);
    this.#box.classList.add(...classes(this.#options.className));
    this.setMaxWidth(this.#options.maxWidth);
  }

  addTo(map) {
    this.remove();
    this.#map = map;
    this.#name(this.#content.querySelector(".mapboxgl-popup-close-button"));
    const put = () => this.#put();
    const close = () => this.remove();
    this.#unlisten = listen(map, [
      ["remove", close], ["move", put], ["resize", put],
      ...(this.#options.closeOnClick ? [["preclick", close]] : []),
      ...(this.#options.closeOnMove ? [["move", close]] : []),
      ["mousemove", ({ lngLat }) => { if (this.#tracks) this.#go(lngLat); }],
    ]);
    map.getContainer().append(this.#box);
    this.#put();
    if (this.#options.focusAfterOpen) this.#content.querySelector(CAN_FOCUS)?.focus({ preventScroll: true });
    return this.fire("open");
  }

  remove() {
    if (!this.#map) return this;
    this.#unlisten();
    this.#map = undefined;
    this.#box.remove();
    return this.fire("close");
  }

  isOpen() { return this.#map !== undefined; }
  getElement() { return this.#box; }
  getLngLat() { return this.#place; }

  setLngLat(place) {
    this.#tracks = false;
    return this.#go(LngLat.convert(place));
  }

  /** Lets it follow the mouse, until `setLngLat`. */
  trackPointer() {
    this.#tracks = true;
    return this;
  }

  setText(text) { return this.#fill(document.createTextNode(text)); }

  /** The page has to trust this text: scripts in it can run. */
  setHTML(html) {
    const inside = document.createElement("template");
    inside.innerHTML = html;
    return this.#fill(inside.content);
  }

  setDOMContent(node) { return this.#fill(node); }

  getMaxWidth() { return this.#box.style.maxWidth; }

  setMaxWidth(width) {
    this.#box.style.maxWidth = width;
    return this.#put();
  }

  getOffset() { return this.#options.offset; }

  setSubpixelPositioning(on = false) {
    this.#options.subpixelPositioning = Boolean(on);
    return this.#put();
  }

  /** A number of pixels away from the place, a point, or a point for each anchor. */
  setOffset(offset) {
    this.#options.offset = offset;
    return this.#put();
  }

  addClassName(name) { this.#box.classList.add(...classes(name)); return this; }
  removeClassName(name) { this.#box.classList.remove(...classes(name)); return this; }
  toggleClassName(name) { return this.#box.classList.toggle(name); }

  #go(place) {
    this.#place = place;
    return this.#put();
  }

  /** Only a map has words for its button. */
  #name(button) { if (this.#map && button) button.ariaLabel = this.#map._getUIString("Popup.Close"); }

  #fill(content) {
    this.#content.replaceChildren(content);
    if (this.#options.closeButton) {
      const button = element("button", "mapboxgl-popup-close-button", this.#content);
      button.type = "button";
      this.#name(button);
      button.textContent = "×";
      button.addEventListener("click", () => this.remove());
    }
    return this.#put();
  }

  /** Puts it where its place is on the screen now. */
  #put() {
    this.#box.hidden = !this.#place;
    if (!this.#map || !this.#place) return this;
    const { clientWidth: width, clientHeight: height } = this.#map.getContainer();
    const { place, point } = locate(this.#map, this.#place);
    this.#place = place;
    const anchor = this.#options.anchor ?? this.#choose(point, width, height);
    const [right, down] = this.#offset(anchor);
    moveTo(this.#box, "mapboxgl-popup", anchor, point.x + right, point.y + down, !this.#options.subpixelPositioning);
    return this;
  }

  /** Above the place, unless there is no room. */
  #choose({ x, y }, width, height) {
    const { offsetWidth, offsetHeight } = this.#box;
    const beside = x < offsetWidth / 2 ? "left" : x > width - offsetWidth / 2 ? "right" : "";
    if (y - offsetHeight + this.#offset("bottom")[1] >= 0) return ["bottom", beside].filter(Boolean).join("-");
    if (y + offsetHeight + this.#offset("top")[1] <= height) return ["top", beside].filter(Boolean).join("-");
    return beside || "bottom";
  }

  #offset(anchor) {
    const { offset } = this.#options;
    if (typeof offset === "number") {
      // Away from the place. Corners go as far as sides do.
      const [across, along] = ANCHORS[anchor].map((part) => (part + 50) / 50);
      const far = offset / (Math.hypot(across, along) || 1);
      return [across * far, along * far];
    }
    const own = Array.isArray(offset) || offset?.x !== undefined ? offset : offset?.[anchor] ?? [0, 0];
    return pointOf(own);
  }
}
