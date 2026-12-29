// What a page can turn on and off about how fingers, the mouse and the keys move a map.

import { Switch } from "./switch.js";

/** The names are those that a page uses, as in `map.dragPan.disable()`. */
export function makeSwitches(engine, { bearingSnap = 7, dragPan = true, scrollZoom = true, doubleClickZoom = true, dragRotate = true, touchZoomRotate = true, touchPitch = true, pitchWithRotate = true }) {
  const all = { dragRotate: new Switch(dragRotate), scrollZoom: new Switch(scrollZoom) };
  const isOn = (name) => all[name]?.isEnabled() ?? false;
  const drags = () => engine.setDragging(isOn("dragPan"), isOn("doubleClickZoom"));
  all.dragPan = new Switch(dragPan);
  all.doubleClickZoom = new Switch(doubleClickZoom);
  const turn = new Switch(true);
  const fingers = () => engine.setTurning(bearingSnap, isOn("touchZoomRotate") && turn.isEnabled(), isOn("touchZoomRotate"));
  all.touchZoomRotate = new Switch(touchZoomRotate);
  all.dragPan.listen(drags);
  all.doubleClickZoom.listen(drags);
  all.touchZoomRotate.listen(fingers);
  turn.listen(fingers);
  Object.assign(all.touchZoomRotate, {
    enableRotation: () => turn.enable(), disableRotation: () => turn.disable(), isRotationEnabled: () => turn.isEnabled(),
    // A double tap that goes on as a drag does not zoom yet. Pages turn that off by this name.
    _tapDragZoom: new Switch(false),
  });
  all.touchPitch = new Switch(touchPitch);
  all.touchPitch.listen((on) => engine.setTilting(on, pitchWithRotate));
  return all;
}
