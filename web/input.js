// Listens to fingers, the mouse and the wheel on a map. What they mean is decided in `pkg/gesture`.

export class Input {
  #holder;
  #finger;
  #held = new Set();
  #turns;
  #rolls;
  #wheels;
  #stop = new AbortController();

  /** Calls `finger` and `wheel` with what happened, and then `after`. `turns` says whether the mouse may turn the map, `rolls` whether it may
   *  roll it with Ctrl and the right button, and `wheels` whether the wheel may zoom it. A press that `takes` says yes to is for something else.
   *  While `isGentle` says so, it takes two fingers to move the map. With `turnKey` held down, the left button turns the map as the right one does. */
  constructor(holder, { finger, wheel, after, turns, rolls = () => false, wheels, takes, isGentle, turnKey = "Control" }) {
    this.#wheels = wheels;
    this.#turns = turns;
    this.#rolls = rolls;
    this.#holder = holder;
    this.#finger = finger;
    // Without this, the browser moves the page instead.
    holder.style.cssText = "position: absolute; inset: 0; touch-action: none; user-select: none; -webkit-user-select: none; cursor: grab";
    const place = ({ clientX, clientY }) => {
      const { left, top } = holder.getBoundingClientRect();
      return [clientX - left, clientY - top];
    };
    const tell = (what) => (event) => {
      finger(what, event.pointerId, ...place(event), event.timeStamp);
      after();
    };
    const { signal } = this.#stop;
    const down = tell("down");
    const [touch, one] = [tell("touch"), tell("finger")];
    const turn = tell("turn");
    const roll = tell("roll");
    holder.addEventListener("pointerdown", (event) => {
      if (takes(event)) return;
      const mouse = event.pointerType === "mouse";
      const rolling = mouse && event.button === 2 && event.ctrlKey && this.#rolls();
      const turning = mouse && !rolling && (event.button === 2 || event.button === 0 && event.getModifierState(turnKey));
      if (turning ? !this.#turns() : mouse && !rolling && event.button !== 0) return;
      // Hear of it outside the map too. A pointer that is gone already cannot do that.
      try { holder.setPointerCapture(event.pointerId); } catch { return; }
      this.#held.add(event.pointerId);
      (rolling ? roll : turning ? turn : event.pointerType !== "touch" ? down : isGentle() ? touch : one)(event);
    }, { signal });
    // Some computers open their menu when the button comes down, others when it goes up again.
    holder.addEventListener("contextmenu", (event) => { if (this.#turns() || this.#rolls()) event.preventDefault(); }, { signal });
    const moved = tell("move");
    holder.addEventListener("pointermove", (event) => { if (holder.hasPointerCapture(event.pointerId)) moved(event); }, { signal });
    for (const [type, what] of [["pointerup", "up"], ["pointercancel", "lost"]]) {
      const ended = tell(what);
      holder.addEventListener(type, (event) => { this.#held.delete(event.pointerId); ended(event); }, { signal });
    }
    holder.addEventListener("wheel", (event) => {
      if (!this.#wheels(event)) return;
      event.preventDefault();
      // Browsers tell a pinch on a touchpad as a wheel with the control key.
      wheel(...place(event), event.deltaY, event.deltaMode, event.ctrlKey);
      after();
    }, { signal, passive: false });
  }

  /** Lets go of all fingers, and stops what they started. */
  letGo() {
    for (const id of this.#held) this.#finger("lost", id, 0, 0, 0);
    this.#held.clear();
    // Touching the map stops a zoom that goes on by itself.
    this.#finger("down", -1, 0, 0, 0);
    this.#finger("lost", -1, 0, 0, 0);
  }

  showDrag(on) { this.#holder.style.cursor = on ? "grabbing" : "grab"; }

  stop() { this.#stop.abort(); }
}
