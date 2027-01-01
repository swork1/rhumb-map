// Tells a page what the mouse and fingers do on a map, and where. What moves the map is in `input.js`.

import { Point } from "./point.js";

const MOUSE = ["mousedown", "mouseup", "click", "dblclick", "mousemove", "mouseover", "mouseout", "contextmenu", "wheel"];
const TOUCH = ["touchstart", "touchmove", "touchend", "touchcancel"];

/** What a listener gets, with the event of the browser as `originalEvent`. */
class PointingEvent {
  defaultPrevented = false;

  constructor(map, originalEvent, points) {
    this.originalEvent = originalEvent;
    this.point = new Point(middle(points, "x"), middle(points, "y"));
    this.lngLat = map.unproject(this.point);
    if (TOUCH.includes(originalEvent.type)) Object.assign(this, { points, lngLats: points.map((point) => map.unproject(point)) });
  }

  /** Keeps the map from moving or zooming because of this. */
  preventDefault() { this.defaultPrevented = true; }
}

const middle = (points, part) => points.reduce((sum, point) => sum + point[part], 0) / points.length;

/** Tells `map` until `signal` stops it. A press that moves more than `tolerance` pixels is no click. */
export function listenToPointing(map, holder, { tolerance, signal, prevented }) {
  const place = ({ clientX, clientY }) => {
    const { left, top } = holder.getBoundingClientRect();
    return new Point(clientX - left, clientY - top);
  };
  let pressed;
  const tell = (event, points, type = event.type) => {
    if (points.length === 0 || !map.listens(type)) return;
    const told = new PointingEvent(map, event, points);
    map.fire(type, told);
    if (told.defaultPrevented) prevented(event);
  };
  for (const type of MOUSE) {
    holder.addEventListener(type, (event) => {
      const point = place(event);
      if (type === "mousedown") pressed = { ...point, button: event.button };
      // Browsers also tell a click or ask for a menu at the end of a drag.
      if ((type === "click" || type === "contextmenu" && pressed?.button === 2) && pressed && Math.hypot(point.x - pressed.x, point.y - pressed.y) > tolerance) return;
      // For what has to be done before any other listener hears of the click, such as closing a popup.
      if (type === "click") tell(event, [point], "preclick");
      tell(event, [point]);
    }, { signal, passive: false });
  }
  for (const type of TOUCH) {
    const ends = type === "touchend" || type === "touchcancel";
    holder.addEventListener(type, (event) => tell(event, Array.from(ends ? event.changedTouches : event.touches, place)), { signal });
  }
}
