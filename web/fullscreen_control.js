import { controlButton } from "./control_button.js";
import { element } from "./element.js";

/** A button that makes the map as large as the screen, and small again. Browsers that cannot do that show no button. */
export class FullscreenControl {
  #map;
  #container;
  #box;
  #button;
  #update = () => this.#show();

  /** `container` is another element to make large, such as one with the map and a list beside it. */
  constructor({ container } = {}) {
    this.#container = container;
  }

  onAdd(map) {
    this.#map = map;
    this.#container ??= map.getContainer();
    this.#box = element("div", "mapboxgl-ctrl mapboxgl-ctrl-group");
    this.#button = controlButton(this.#box, "", "", () => {
      const going = document.fullscreenElement === this.#container ? document.exitFullscreen() : this.#container.requestFullscreen();
      going.catch((error) => map.fire("error", { error }));
    });
    this.#box.hidden = !document.fullscreenEnabled;
    document.addEventListener("fullscreenchange", this.#update);
    this.#show();
    return this.#box;
  }

  onRemove() {
    document.removeEventListener("fullscreenchange", this.#update);
    this.#box.remove();
  }

  #show() {
    const large = document.fullscreenElement === this.#container;
    const says = this.#map._getUIString(large ? "FullscreenControl.Exit" : "FullscreenControl.Enter");
    Object.assign(this.#button, { className: large ? "mapboxgl-ctrl-shrink" : "mapboxgl-ctrl-fullscreen", ariaLabel: says, title: says });
  }
}
