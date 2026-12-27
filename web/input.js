// Listens to fingers, the mouse and the wheel on a map. What they mean is decided in `pkg/gesture`.

export class Input {
  #holder;
  #stop = new AbortController();

  /** Calls `finger` and `wheel` with what happened, and then `after`. */
  constructor(holder, { finger, wheel, after }) {
    this.#holder = holder;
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
    holder.addEventListener("pointerdown", (event) => {
      if (event.pointerType === "mouse" && event.button !== 0) return;
      // Hear of it outside the map too. A pointer that is gone already cannot do that.
      try { holder.setPointerCapture(event.pointerId); } catch { return; }
      down(event);
    }, { signal });
    const moved = tell("move");
    holder.addEventListener("pointermove", (event) => { if (holder.hasPointerCapture(event.pointerId)) moved(event); }, { signal });
    holder.addEventListener("pointerup", tell("up"), { signal });
    holder.addEventListener("pointercancel", tell("lost"), { signal });
    holder.addEventListener("wheel", (event) => {
      event.preventDefault();
      // Browsers tell a pinch on a touchpad as a wheel with the control key.
      wheel(...place(event), event.deltaY, event.deltaMode, event.ctrlKey);
      after();
    }, { signal, passive: false });
  }

  showDrag(on) { this.#holder.style.cursor = on ? "grabbing" : "grab"; }

  stop() { this.#stop.abort(); }
}
