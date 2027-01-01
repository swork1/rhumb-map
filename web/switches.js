// What a page can turn on and off about how fingers, the mouse and the keys move a map.

import { Switch } from "./switch.js";

/** A switch that can act around the middle of the map instead of the pointer when given `around: "center"`. */
class AroundSwitch extends Switch {
  #around;

  constructor(on, center = false) {
    super(Boolean(on));
    this.#around = this.isInMiddle = typeof on === "object" && on !== null && on.around !== undefined ? on.around === "center" : Boolean(center);
  }

  enable({ around } = {}) {
    this.isInMiddle = around === undefined ? this.#around : around === "center";
    super.enable();
  }
}

/** The wheel, and two fingers on a touchpad. A page can say how much of a zoom one pixel of them is. */
class ScrollZoom extends AroundSwitch {
  rates = [1, 1]; // how much faster than usual: two fingers, and the wheel

  setZoomRate(rate) { this.rates[0] = rate * 100; }
  setWheelZoomRate(rate) { this.rates[1] = rate * 450; }
}

class DragPan extends Switch {
  #setGlide;
  constructor(on, setGlide) { super(on); this.#setGlide = setGlide; if (on && typeof on === "object") setGlide(on); }
  enable(options) { if (options && typeof options === "object") this.#setGlide(options); super.enable(); }
}

/** The names are those that a page uses, as in `map.dragPan.disable()`. */
export function makeSwitches(engine, { bearingSnap = 7, dragPan = true, scrollZoom = true, doubleClickZoom = true, dragRotate = true, touchZoomRotate = true, touchPitch = true, pitchWithRotate = true, aroundCenter = false }) {
  const all = {
    dragPan: new DragPan(dragPan, (opts) => engine.setGlide(opts)), doubleClickZoom: new Switch(doubleClickZoom), scrollZoom: new ScrollZoom(scrollZoom, aroundCenter), dragRotate: new Switch(dragRotate),
    touchZoomRotate: new AroundSwitch(touchZoomRotate, aroundCenter), touchPitch: new Switch(touchPitch),
  };
  for (const [name, one] of Object.entries(all)) one.isActive = () => engine.isActive(name);
  const isOn = (name) => all[name].isEnabled();
  const drags = () => engine.setDragging(isOn("dragPan"), isOn("doubleClickZoom"));
  for (const name of ["dragPan", "doubleClickZoom"]) all[name].listen(drags);

  // The second is for a double tap that goes on as a drag. Pages also turn that off by its name with a line.
  const [twist, tapDrag] = [new Switch(true), new Switch(true)];
  const twists = () => {
    const on = isOn("touchZoomRotate");
    engine.setTurning(bearingSnap, on && twist.isEnabled(), on, on && tapDrag.isEnabled(), all.touchZoomRotate.isInMiddle);
  };
  for (const one of [all.touchZoomRotate, twist, tapDrag]) one.listen(twists);
  all.touchZoomRotate.withParts({ Rotation: twist, TapDragZoom: tapDrag })._tapDragZoom = tapDrag;

  const [tilt, turn] = [new Switch(pitchWithRotate), new Switch(true)];
  const tilts = () => engine.setTilting(isOn("touchPitch"), pitchWithRotate && tilt.isEnabled(), turn.isEnabled());
  for (const one of [all.touchPitch, tilt, turn]) one.listen(tilts);
  all.dragRotate.withParts({ Pitch: tilt, Rotation: turn });
  return all;
}
