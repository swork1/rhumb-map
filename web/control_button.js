import { element } from "./element.js";

/** Makes a button for a control in `box`. Its picture comes from `rhumb-map.css`, by the name. */
export function controlButton(box, name, says, act) {
  const button = element("button", name, box);
  Object.assign(button, { type: "button", ariaLabel: says, title: says });
  element("span", "mapboxgl-ctrl-icon", button).ariaHidden = "true";
  button.addEventListener("click", act);
  return button;
}
