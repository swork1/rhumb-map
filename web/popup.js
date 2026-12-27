// A box with text of the page, that points at a place on the map. `rhumb-map.css` has its looks.

import { Evented } from "./events.js";
import { LngLat } from "./lng_lat.js";

const OPTIONS = { closeButton: true, closeOnClick: true, closeOnMove: false, focusAfterOpen: true, anchor: undefined, offset: 0, className: "",
  maxWidth: "240px" };
/** How far the box is moved from where it points, in parts of its width and height. */
const ANCHORS = {
  center: [-50, -50], top: [-50, 0], bottom: [-50, -100], left: [0, -50], right: [-100, -50],
  "top-left": [0, 0], "top-right": [-100, 0], "bottom-left": [0, -100], "bottom-right": [-100, -100],
};
const CAN_FOCUS = "a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex='-1'])";

const classes = (names) => (names ?? "").split(/\s+/).filter(Boolean);

function element(kind, name, parent) {
  const made = document.createElement(kind);
  made.className = name;
  parent?.append(made);
  return made;
}

export class Popup extends Evented {
  #options;
  #map;
  #place;
  #tracks = false; // it follows the mouse
  #box = element("div", "mapboxgl-popup");
  #content;
  #listeners = [];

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
    this.#listen("remove", () => this.remove());
    this.#listen("move", () => this.#put());
    this.#listen("resize", () => this.#put());
    if (this.#options.closeOnClick) this.#listen("click", () => this.remove());
    if (this.#options.closeOnMove) this.#listen("move", () => this.remove());
    this.#listen("mousemove", ({ lngLat }) => { if (this.#tracks) this.#go(lngLat); });
    map.getContainer().append(this.#box);
    this.#put();
    if (this.#options.focusAfterOpen) this.#content.querySelector(CAN_FOCUS)?.focus({ preventScroll: true });
    return this.fire("open");
  }

  remove() {
    if (!this.#map) return this;
    for (const [type, listener] of this.#listeners) this.#map.off(type, listener);
    this.#listeners = [];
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

  /** A number of pixels away from the place, a point, or a point for each anchor. */
  setOffset(offset) {
    this.#options.offset = offset;
    return this.#put();
  }

  addClassName(name) { this.#box.classList.add(...classes(name)); return this; }
  removeClassName(name) { this.#box.classList.remove(...classes(name)); return this; }
  toggleClassName(name) { return this.#box.classList.toggle(name); }

  #listen(type, listener) {
    this.#listeners.push([type, listener]);
    this.#map.on(type, listener);
  }

  #go(place) {
    this.#place = place;
    return this.#put();
  }

  #fill(content) {
    this.#content.replaceChildren(content);
    if (this.#options.closeButton) {
      const button = element("button", "mapboxgl-popup-close-button", this.#content);
      button.type = "button";
      button.ariaLabel = "Close popup";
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
    let point = this.#map.project(this.#place);
    if (point.x < 0 || point.x > width) {
      // The world repeats itself. Stay in this copy while it can be seen, and else go to the nearest.
      const { lng, lat } = this.#place;
      this.#place = new LngLat(lng + 360 * Math.round((this.#map.getCenter().lng - lng) / 360), lat);
      point = this.#map.project(this.#place);
    }
    const anchor = this.#options.anchor ?? this.#choose(point, width, height);
    for (const name of Object.keys(ANCHORS)) this.#box.classList.toggle(`mapboxgl-popup-anchor-${name}`, name === anchor);
    const [right, down] = this.#offset(anchor);
    const [across, along] = ANCHORS[anchor];
    this.#box.style.transform = `translate(${across}%, ${along}%) translate(${Math.round(point.x + right)}px, ${Math.round(point.y + down)}px)`;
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
    return Array.isArray(own) ? own : [own.x, own.y];
  }
}
