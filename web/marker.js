// A pin, or an element of the page, that stays at a place on the map. `rhumb-map.css` has its looks.

import { element } from "./element.js";
import { Evented, listen } from "./events.js";
import { LngLat } from "./lng_lat.js";
import { ANCHORS, classes, locate, moveTo } from "./placing.js";
import { pointOf } from "./point.js";

const OPTIONS = { element: undefined, anchor: undefined, offset: [0, 0], color: "#3b82c4", scale: 1, draggable: false, clickTolerance: 3, rotation: 0, rotationAlignment: "auto", pitchAlignment: "auto",
  className: "", opacity: undefined, occludedOpacity: 0.2, opacityWhenCovered: undefined, subpixelPositioning: false };
const PIN = { width: 26, height: 36 };

function pin(color, scale) {
  const box = element("div", "");
  box.innerHTML = `<svg viewBox="0 0 26 36" aria-hidden="true"><path d="M13 35C10 26 1 21 1 13a12 12 0 0 1 24 0c0 8-9 13-12 22z" stroke="#0006"/><circle cx="13" cy="13" r="5" fill="#fff"/></svg>`;
  const [picture] = box.children;
  picture.setAttribute("width", PIN.width * scale);
  picture.setAttribute("height", PIN.height * scale);
  picture.style.display = "block";
  picture.querySelector("path").style.fill = color;
  return box;
}

export class Marker extends Evented {
  #options;
  #map;
  #place;
  #box;
  #popup;
  #wasOpen; // the popup, before a click
  #grip; // where it is held, while it is dragged
  #unlisten;
  #covered = false;
  #ownOpacity; // the inline opacity that the page gave to the element
  #asked = -Infinity; // when it last asked the map whether higher ground hides it

  constructor(options = {}) {
    super();
    // An element can also be the first of two arguments.
    if (options instanceof HTMLElement) options = { ...arguments[1], element: options };
    this.#options = { ...OPTIONS, ...options };
    for (const name of Object.keys(options)) if (!(name in OPTIONS)) console.warn(`Rhumb Map: not supported yet: the option "${name}" of a marker`);
    const { element: own, color, scale } = this.#options;
    if (this.#options.opacityWhenCovered !== undefined) this.#options.occludedOpacity = this.#options.opacityWhenCovered;
    // The tip of the pin is at its place.
    this.#options.anchor ??= own ? "center" : "bottom";
    if (!Object.hasOwn(ANCHORS, this.#options.anchor)) throw new Error(`a marker has no anchor "${this.#options.anchor}"`);
    this.#box = own ?? pin(color, scale);
    this.#ownOpacity = this.#box.style.opacity;
    if (this.#options.opacity !== undefined) this.#box.style.opacity = this.#options.opacity;
    this.#box.classList.add("mapboxgl-marker", ...classes(this.#options.className));
    this.#box.addEventListener("pointerdown", (event) => this.#hold(event));
    this.#box.addEventListener("pointermove", (event) => this.#drag(event));
    for (const type of ["pointerup", "pointercancel"]) this.#box.addEventListener(type, () => this.#letGo());
    this.#box.addEventListener("keydown", (event) => { if (event.target === this.#box && ["Enter", " "].includes(event.key)) { event.preventDefault(); this.togglePopup(); } });
  }

  addTo(map) {
    this.remove();
    this.#map = map;
    if (!this.#box.hasAttribute("aria-label")) this.#box.ariaLabel = map._getUIString("Marker.Title");
    this.#unlisten = listen(map, {
      move: () => this.#put(), resize: () => this.#put(), idle: () => this.#put(true), remove: () => this.remove(), preclick: () => { this.#wasOpen = this.#popup?.isOpen(); },
      // The popup may have closed because of this click already.
      click: ({ originalEvent }) => { if (this.#box.contains(originalEvent.target) && this.#wasOpen === this.#popup?.isOpen()) this.togglePopup(); },
    });
    map.getCanvasContainer().append(this.#box);
    return this.#put(true);
  }

  remove() {
    if (!this.#map) return this;
    this.#unlisten();
    this.#map = undefined;
    this.#grip = undefined;
    this.#popup?.remove();
    this.#box.remove();
    return this;
  }

  getElement() { return this.#box; }
  getLngLat() { return this.#place; }

  setLngLat(place) {
    this.#place = LngLat.convert(place);
    return this.#put(true);
  }

  /** Both may be a number or a string, and one that is not given stays. Without arguments both go back to their defaults. */
  setOpacity(opacity, opacityWhenCovered) {
    const { opacity: now, occludedOpacity } = opacity === undefined && opacityWhenCovered === undefined ? OPTIONS : this.#options;
    Object.assign(this.#options, { opacity: opacity ?? now, occludedOpacity: opacityWhenCovered ?? occludedOpacity });
    this.#fade();
    return this;
  }

  /** A click on the marker opens and closes this popup. Without one, it has none any more. */
  setPopup(popup) {
    this.#popup?.remove();
    this.#popup = popup;
    if (popup) this.#box.tabIndex = 0; else this.#box.removeAttribute("tabindex");
    // Above the pin, or below its tip.
    if (popup && popup.getOffset() === undefined && !this.#options.element) {
      const [height, side] = [PIN.height * this.#options.scale, (PIN.width / 2) * this.#options.scale];
      const middle = side - height;
      popup.setOffset({ bottom: [0, -height], "bottom-left": [0, -height], "bottom-right": [0, -height], left: [side, middle], right: [-side, middle] });
    }
    return this.#put();
  }

  getPopup() { return this.#popup; }

  togglePopup() {
    if (this.#popup?.isOpen()) this.#popup.remove();
    else if (this.#map && this.#place && !this.#covered) this.#popup?.setLngLat(this.#place).addTo(this.#map);
    return this;
  }

  getOffset() { const [x, y] = pointOf(this.#options.offset); return { x, y }; }
  setOffset(offset) { return this.#set("offset", offset); }
  isDraggable() { return this.#options.draggable; }
  setDraggable(on = false) { return this.#set("draggable", on); }
  getRotation() { return this.#options.rotation; }
  /** In degrees, clockwise. */
  setRotation(degrees = 0) { return this.#set("rotation", degrees); }

  getRotationAlignment() { return this.#options.rotationAlignment; }
  /** On the "map" it turns with it. On the "viewport", or with "auto", it does not. */
  setRotationAlignment(alignment = "auto") { return this.#set("rotationAlignment", alignment); }

  getPitchAlignment() { return this.#options.pitchAlignment === "auto" ? this.#options.rotationAlignment : this.#options.pitchAlignment; }
  /** On the "map" it lies flat on tilted ground. On the "viewport", or with "auto", it follows the rotation alignment. */
  setPitchAlignment(alignment = "auto") { return this.#set("pitchAlignment", alignment); }
  setSubpixelPositioning(on = false) { return this.#set("subpixelPositioning", Boolean(on)); }

  addClassName(name) { this.#box.classList.add(...classes(name)); return this; }
  removeClassName(name) { this.#box.classList.remove(...classes(name)); return this; }
  toggleClassName(name) { return this.#box.classList.toggle(name); }

  #set(name, value) {
    this.#options[name] = value;
    return this.#put();
  }

  /** Puts it where its place is on the screen now, with its popup. */
  #put(force = false) {
    if (!this.#map || !this.#place) return this;
    const { place, point } = locate(this.#map, this.#place);
    this.#place = place;
    const { offset, anchor, rotationAlignment } = this.#options;
    const rotation = this.#options.rotation - (rotationAlignment === "map" ? this.#map.getBearing() : 0);
    const pitch = this.getPitchAlignment() === "map" ? this.#map.getPitch() : 0;
    const [right, down] = pointOf(offset);
    const turn = `${pitch ? ` rotateX(${pitch}deg)` : ""}${rotation ? ` rotate(${rotation}deg)` : ""}`;
    moveTo(this.#box, "mapboxgl-marker", anchor, point.x + right, point.y + down, !this.#options.subpixelPositioning, turn);
    if (this.#popup?.isOpen() && this.#popup.getLngLat() !== place) this.#popup.setLngLat(place);
    const now = performance.now();
    if (force || now - this.#asked >= 100) this.#look(now);
    return this;
  }

  /** Asks the map whether higher ground hides it, and shows it faint if so. */
  #look(now) {
    this.#asked = now;
    const { offset, anchor, scale } = this.#options;
    const pin = !this.#options.element && anchor === "bottom" ? PIN.height * scale / 2 : 0;
    this.#cover(this.#map._covered(this.#place, Math.max(0, -pointOf(offset)[1]) + pin));
  }

  #cover(on) {
    if (on === this.#covered) return;
    if (on && this.#options.opacity === undefined) this.#ownOpacity = this.#box.style.opacity;
    this.#covered = on;
    this.#box.classList.toggle("mapboxgl-marker-covered", on);
    if (on) this.#popup?.remove();
    this.#fade();
  }

  #fade() { this.#box.style.opacity = this.#covered ? this.#options.occludedOpacity : this.#options.opacity ?? this.#ownOpacity; }

  #hold(event) {
    if (!this.#options.draggable || !this.#map || !this.#place || this.#grip || (event.pointerType === "mouse" && event.button !== 0)) return;
    // The map would move too.
    event.stopPropagation();
    this.#box.setPointerCapture(event.pointerId);
    this.#grip = { id: event.pointerId, x: event.clientX, y: event.clientY, from: this.#map.project(this.#place), moved: false };
  }

  #drag(event) {
    if (event.pointerId !== this.#grip?.id) return;
    const { x, y, from, moved } = this.#grip;
    const [right, down] = [event.clientX - x, event.clientY - y];
    if (!moved && Math.hypot(right, down) <= this.#options.clickTolerance) return;
    this.#grip.moved = true;
    if (!moved) this.fire("dragstart");
    // A listener can take it off the map.
    if (this.#map) this.setLngLat(this.#map.unproject([from.x + right, from.y + down]));
    this.fire("drag");
  }

  #letGo() {
    const moved = this.#grip?.moved;
    this.#grip = undefined;
    if (moved) this.fire("dragend");
  }
}
