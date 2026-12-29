// What a page can turn on and off about how fingers, the mouse and the keys move a map.

import { Switch } from "./switch.js";

/** The wheel, and two fingers on a touchpad. A page can say how much of a zoom one pixel of them is. */
class ScrollZoom extends Switch {
  rates = [1, 1]; // how much faster than usual: two fingers, and the wheel
  isInMiddle = false;

  /** With `around: "center"`, it zooms around the middle of the map instead of the mouse. */
  enable({ around } = {}) {
    this.isInMiddle = around === "center";
    super.enable();
  }

  setZoomRate(rate) { this.rates[0] = rate * 100; }
  setWheelZoomRate(rate) { this.rates[1] = rate * 450; }
}

/** With `around: "center"`, two fingers zoom and turn around the middle of the map instead of the one between them. */
class TouchZoomRotate extends Switch {
  isInMiddle = false;

  enable({ around } = {}) {
    this.isInMiddle = around === "center";
    super.enable();
  }
}

class DragPan extends Switch {
  #setGlide;
  constructor(on, setGlide) { super(on); this.#setGlide = setGlide; if (on && typeof on === "object") setGlide(on); }
  enable(options) { if (options && typeof options === "object") this.#setGlide(options); super.enable(); }
}

/** The names are those that a page uses, as in `map.dragPan.disable()`. */
export function makeSwitches(engine, { bearingSnap = 7, dragPan = true, scrollZoom = true, doubleClickZoom = true, dragRotate = true, touchZoomRotate = true, touchPitch = true, pitchWithRotate = true }) {
  const all = {
    dragPan: new DragPan(dragPan, (opts) => engine.setGlide(opts)), doubleClickZoom: new Switch(doubleClickZoom), scrollZoom: new ScrollZoom(scrollZoom), dragRotate: new Switch(dragRotate),
    touchZoomRotate: new TouchZoomRotate(touchZoomRotate), touchPitch: new Switch(touchPitch),
  };
  for (const [name, one] of Object.entries(all)) {
    const bit = 1 << ["dragPan", "dragRotate", "touchZoomRotate", "touchPitch", "scrollZoom", "doubleClickZoom"].indexOf(name);
    one.isActive = () => (engine.call("map_active") & bit) !== 0;
  }
  const isOn = (name) => all[name].isEnabled();
  const drags = () => engine.call("map_set_dragging", isOn("dragPan") ? 1 : 0, isOn("doubleClickZoom") ? 1 : 0);
  for (const name of ["dragPan", "doubleClickZoom"]) all[name].listen(drags);

  // The second is for a double tap that goes on as a drag. Pages also turn that off by its name with a line.
  const [twist, tapDrag] = [new Switch(true), new Switch(true)];
  const twists = () => {
    const on = isOn("touchZoomRotate");
    engine.call("map_set_turning", bearingSnap, on && twist.isEnabled(), on, on && tapDrag.isEnabled(), all.touchZoomRotate.isInMiddle);
  };
  for (const one of [all.touchZoomRotate, twist, tapDrag]) one.listen(twists);
  all.touchZoomRotate.withParts({ Rotation: twist, TapDragZoom: tapDrag })._tapDragZoom = tapDrag;

  const [tilt, turn] = [new Switch(pitchWithRotate), new Switch(true)];
  const tilts = () => engine.call("map_set_tilting", isOn("touchPitch") ? 1 : 0, pitchWithRotate && tilt.isEnabled() ? 1 : 0, turn.isEnabled() ? 1 : 0);
  for (const one of [all.touchPitch, tilt, turn]) one.listen(tilts);
  all.dragRotate.withParts({ Pitch: tilt, Rotation: turn });
  return all;
}
