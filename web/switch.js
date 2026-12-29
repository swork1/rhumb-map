/** Something of a map that a page can turn on and off, such as `map.dragRotate`. */
export class Switch {
  #on;
  #changed = () => {};

  constructor(on) { this.#on = Boolean(on); }

  /** `changed` hears how it is, now and after every change. */
  listen(changed) {
    this.#changed = changed;
    changed(this.#on);
    return this;
  }

  /** Gives parts of this their own calls. With `{ Pitch: part }` those are `enablePitch`, `disablePitch` and `isPitchEnabled`. */
  withParts(parts) {
    for (const [name, part] of Object.entries(parts)) {
      this[`enable${name}`] = () => part.enable();
      this[`disable${name}`] = () => part.disable();
      this[`is${name}Enabled`] = () => part.isEnabled();
    }
    return this;
  }

  enable() { this.#set(true); }
  disable() { this.#set(false); }
  isEnabled() { return this.#on; }

  #set(on) {
    this.#on = on;
    this.#changed(on);
  }
}
