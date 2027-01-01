import { controlButton } from "./control_button.js";
import { element } from "./element.js";
import { Evented } from "./events.js";

/** A button that makes the map as large as the screen, and small again. With `pseudo`, or without the Fullscreen API, a class fills the window instead. */
export class FullscreenControl extends Evented {
  #map;
  #container;
  #box;
  #button;
  #pseudo;
  #large = false;
  #update = () => this.#show();

  /** `container` is another element to make large, such as one with the map and a list beside it. */
  constructor({ container, pseudo = false } = {}) {
    super();
    this.#container = container;
    this.#pseudo = pseudo;
  }

  onAdd(map) {
    this.#map = map;
    this.#container ??= map.getContainer();
    this.#box = element("div", "mapboxgl-ctrl mapboxgl-ctrl-group");
    this.#button = controlButton(this.#box, "", "", () => this.#toggle());
    document.addEventListener("fullscreenchange", this.#update);
    this.#show();
    return this.#box;
  }

  onRemove() {
    document.removeEventListener("fullscreenchange", this.#update);
    if (this.#large && this.#pseudoUsed()) {
      this.#container.classList.remove("mapboxgl-pseudo-fullscreen");
      this.#large = false;
      this.#map.resize();
      this.fire("fullscreenend");
    }
    this.#box.remove();
    this.#map = undefined;
  }

  #pseudoUsed() { return this.#pseudo || !document.fullscreenEnabled; }

  #toggle() {
    if (!this.#pseudoUsed()) {
      const going = document.fullscreenElement === this.#container ? document.exitFullscreen() : this.#container.requestFullscreen();
      going.catch((error) => this.#map.fire("error", { error }));
      return;
    }
    this.#container.classList.toggle("mapboxgl-pseudo-fullscreen");
    this.#map.resize();
    this.#show();
  }

  #show() {
    if (!this.#map) return;
    const large = this.#pseudoUsed() ? this.#container.classList.contains("mapboxgl-pseudo-fullscreen") : document.fullscreenElement === this.#container;
    const says = this.#map._getUIString(large ? "FullscreenControl.Exit" : "FullscreenControl.Enter");
    if (large !== this.#large) this.fire(large ? "fullscreenstart" : "fullscreenend");
    this.#large = large;
    Object.assign(this.#button, { className: large ? "mapboxgl-ctrl-shrink" : "mapboxgl-ctrl-fullscreen", ariaLabel: says, title: says });
  }
}
