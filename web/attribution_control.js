import { element } from "./element.js";

const NARROW = 640; // pixels

/** Says whom the map comes from. On a narrow map it closes at the first drag, and a button opens it. */
export class AttributionControl {
  #map;
  #box;
  #text;
  #button;
  #said;
  #options;
  #listeners = { idle: () => this.#fill(), "style.load": () => this.#fill(), resize: () => this.#fold(), dragstart: () => this.#open(false) };

  /** `compact` says whether it can close, whatever the width of the map. The page has to trust `customAttribution`: it is HTML. */
  constructor(options = {}) {
    this.#options = options;
  }

  getDefaultPosition() { return "bottom-right"; }

  onAdd(map) {
    this.#map = map;
    this.#box = element("div", "mapboxgl-ctrl mapboxgl-ctrl-attrib mapboxgl-compact-show");
    this.#button = element("button", "mapboxgl-ctrl-attrib-button", this.#box);
    Object.assign(this.#button, { type: "button", ariaLabel: map._getUIString("AttributionControl.ToggleAttribution"), ariaExpanded: "true", textContent: "i" });
    this.#button.addEventListener("click", () => this.#open(!this.#box.classList.contains("mapboxgl-compact-show")));
    this.#text = element("div", "mapboxgl-ctrl-attrib-inner", this.#box);
    for (const [type, listener] of Object.entries(this.#listeners)) map.on(type, listener);
    this.#fill();
    this.#fold();
    return this.#box;
  }

  onRemove(map) {
    for (const [type, listener] of Object.entries(this.#listeners)) map.off(type, listener);
    this.#box.remove();
  }

  #open(on) {
    this.#box.classList.toggle("mapboxgl-compact-show", on);
    this.#button.ariaExpanded = String(on);
  }

  #fold() {
    this.#box.classList.toggle("mapboxgl-compact", this.#options.compact ?? this.#map.getContainer().clientWidth <= NARROW);
  }

  #fill() {
    const credits = this.#map.getCredits();
    if (this.#said === credits.join("\n")) return;
    this.#said = credits.join("\n");
    const own = [this.#options.customAttribution ?? []].flat().map(read);
    const parts = [...own, ...credits.map((html) => onlyLinks(read(html)))];
    this.#text.replaceChildren(...parts.flatMap((part, i) => i > 0 ? [" | ", part] : [part]));
    this.#box.hidden = parts.length === 0;
  }
}

/** Nothing in it runs while it is read. */
function read(html) {
  const inside = document.createElement("template");
  inside.innerHTML = html;
  return inside.content;
}

/** Credits also come from map files and styles of others, so only text and links to other pages stay. */
function onlyLinks(node) {
  const safe = document.createDocumentFragment();
  for (const child of node.childNodes) {
    if (child.nodeType === Node.TEXT_NODE) safe.append(child.data);
    if (child.nodeType !== Node.ELEMENT_NODE || child.matches("script, style, template")) continue;
    const inside = onlyLinks(child);
    if (!/^https?:\/\//i.test(child.getAttribute("href") ?? "") || !child.matches("a")) { safe.append(inside); continue; }
    const link = document.createElement("a");
    Object.assign(link, { href: child.getAttribute("href"), target: "_blank", rel: "noopener nofollow" });
    link.append(inside);
    safe.append(link);
  }
  return safe;
}
