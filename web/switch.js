/** Something of a map that a page can turn on and off, such as `map.dragRotate`. */
export class Switch {
  #on;
  #changed = () => {};

  constructor(on) { this.#on = Boolean(on); }

  /** `changed` hears how it is, now and after every change. */
  listen(changed) {
    this.#changed = changed;
    changed(this.#on);
  }

  enable() { this.#set(true); }
  disable() { this.#set(false); }
  isEnabled() { return this.#on; }

  #set(on) {
    this.#on = on;
    this.#changed(on);
  }
}
