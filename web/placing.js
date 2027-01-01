// Puts elements of the page at places on the map, for popups and markers.

import { now } from "./clock.js";
import { LngLat } from "./lng_lat.js";

/** How far an element is moved from its place, in parts of its width and height, so that this part of it is there. */
export const ANCHORS = {
  center: [-50, -50], top: [-50, 0], bottom: [-50, -100], left: [0, -50], right: [-100, -50],
  "top-left": [0, 0], "top-right": [-100, 0], "bottom-left": [0, -100], "bottom-right": [-100, -100],
};

/** The separate names in a `className`. */
export const classes = (names) => (names ?? "").split(/\s+/).filter(Boolean);

/** Where a place is on the screen, and in which copy of the world: it stays in its own while that can be seen, and else goes to the nearest. */
export function locate(map, place) {
  const point = map.project(place);
  if (point.x >= 0 && point.x <= map._width()) return { place, point };
  const near = new LngLat(place.lng + 360 * Math.round((map.getCenter().lng - place.lng) / 360), place.lat);
  return { place: near, point: map.project(near) };
}

/** Moves an element there. `kind` is the name of its class, which gets another one for the anchor. */
export function moveTo(box, kind, anchor, x, y, round, more = "") {
  for (const name of Object.keys(ANCHORS)) box.classList.toggle(`${kind}-anchor-${name}`, name === anchor);
  const [across, along] = ANCHORS[anchor];
  const [atX, atY] = round ? [Math.round(x), Math.round(y)] : [x, y];
  box.style.transform = `translate(${across}%, ${along}%) translate(${atX}px, ${atY}px)${more}`;
}

/** Asks the map whether higher ground hides a place, at most once in 100 ms unless `force`. Returns nothing when it did not ask. */
export function coverAsk(map) {
  let asked = -Infinity;
  return (place, higher, force = false) => {
    const at = now();
    if (!force && at - asked < 100) return undefined;
    asked = at;
    return map._covered(place, higher);
  };
}
