/** Something of a map that a page can turn on and off, such as `map.dragRotate`. */
export class Switch {
  #on;
  #changed;

  /** `changed` hears how it is, now and after every change. */
  constructor(on, changed = () => {}) {
    this.#changed = changed;
    this.#set(on);
  }

  enable() { this.#set(true); }
  disable() { this.#set(false); }
  isEnabled() { return this.#on; }

  #set(on) {
    this.#on = Boolean(on);
    this.#changed(this.#on);
  }
}
