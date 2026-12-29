// What a page can turn on and off about how fingers, the mouse and the keys move a map.

import { warn } from "./moves.js";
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

class TouchZoomRotate extends Switch {
  enable({ around } = {}) {
    if (around === "center") warn("around in touchZoomRotate.enable");
    super.enable();
  }
}

/** The names are those that a page uses, as in `map.dragPan.disable()`. */
export function makeSwitches(engine, { bearingSnap = 7, dragPan = true, scrollZoom = true, doubleClickZoom = true, dragRotate = true, touchZoomRotate = true, touchPitch = true, pitchWithRotate = true }) {
  const all = {
    dragPan: new Switch(dragPan), doubleClickZoom: new Switch(doubleClickZoom), scrollZoom: new ScrollZoom(scrollZoom), dragRotate: new Switch(dragRotate),
    touchZoomRotate: new TouchZoomRotate(touchZoomRotate), touchPitch: new Switch(touchPitch),
  };
  for (const [name, one] of Object.entries(all)) one.isActive = () => engine.isActive(name);
  const isOn = (name) => all[name].isEnabled();
  const drags = () => engine.setDragging(isOn("dragPan"), isOn("doubleClickZoom"));
  for (const name of ["dragPan", "doubleClickZoom"]) all[name].listen(drags);

  const twist = new Switch(true);
  const twists = () => engine.setTurning(bearingSnap, isOn("touchZoomRotate") && twist.isEnabled(), isOn("touchZoomRotate"));
  for (const one of [all.touchZoomRotate, twist]) one.listen(twists);
  // A double tap that goes on as a drag does not zoom yet. Pages turn that off by the second name too.
  const tapDrag = new Switch(false);
  all.touchZoomRotate.withParts({ Rotation: twist, TapDragZoom: tapDrag })._tapDragZoom = tapDrag;

  const [tilt, turn] = [new Switch(pitchWithRotate), new Switch(true)];
  const tilts = () => engine.setTilting(isOn("touchPitch"), pitchWithRotate && tilt.isEnabled(), turn.isEnabled());
  for (const one of [all.touchPitch, tilt, turn]) one.listen(tilts);
  all.dragRotate.withParts({ Pitch: tilt, Rotation: turn });
  return all;
}
