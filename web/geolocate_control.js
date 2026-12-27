import { controlButton } from "./control_button.js";
import { element } from "./element.js";
import { Evented } from "./events.js";
import { LngLat } from "./lng_lat.js";
import { Marker } from "./marker.js";

const OPTIONS = { positionOptions: { enableHighAccuracy: false, timeout: 6000 }, fitBoundsOptions: { maxZoom: 15 }, trackUserLocation: false,
  showAccuracyCircle: true, showUserLocation: true, geolocation: undefined };
const REFUSED = 1; // the code of the browser when the person says no
/** The class of the button for each state. */
const LOOKS = {
  off: [], waiting: ["waiting"], following: ["active"], lost: ["active-error"],
  // The map went somewhere else, and the dot still follows.
  behind: ["background"], "lost behind": ["background-error"],
};

/**
 * A button that shows where the person is. With `trackUserLocation` it follows them, until they move the map or press it again.
 * It tells `geolocate`, `error`, `trackuserlocationstart` and `trackuserlocationend`.
 */
export class GeolocateControl extends Evented {
  #options;
  #geolocation;
  #map;
  #box;
  #button;
  #dot;
  #circle;
  #state = "off";
  #watch; // the number of the browser for what follows the person
  #turn = 0; // answers to an older question do nothing
  #last; // where the person was
  #own = false; // this moves the map now
  #left = () => { if (!this.#own) this.#leave(); };
  #sized = () => this.#size();

  constructor(options = {}) {
    super();
    this.#options = { ...OPTIONS, ...options };
    for (const name of Object.keys(options)) if (!(name in OPTIONS)) console.warn(`Rhumb Map: not supported yet: the option "${name}" of finding the person`);
    this.#geolocation = this.#options.geolocation ?? navigator.geolocation;
  }

  onAdd(map) {
    this.#map = map;
    this.#box = element("div", "mapboxgl-ctrl mapboxgl-ctrl-group");
    this.#button = controlButton(this.#box, "mapboxgl-ctrl-geolocate", "Find my location", () => this.trigger());
    if (this.#options.trackUserLocation) this.#button.ariaPressed = "false";
    // Browsers only tell pages with a safe connection.
    if (!this.#geolocation) this.#refuse();
    this.#dot = new Marker({ element: element("div", "mapboxgl-user-location-dot") });
    this.#circle = new Marker({ element: element("div", "mapboxgl-user-location-accuracy-circle") });
    // A drag or the wheel can take over while this moves the map, without another start of a movement.
    for (const type of ["movestart", "dragstart", "wheel"]) map.on(type, this.#left);
    for (const type of ["zoom", "resize"]) map.on(type, this.#sized);
    return this.#box;
  }

  onRemove(map) {
    this.#stop();
    for (const type of ["movestart", "dragstart", "wheel"]) map.off(type, this.#left);
    for (const type of ["zoom", "resize"]) map.off(type, this.#sized);
    this.#box.remove();
    this.#map = undefined;
  }

  /** The same as a press on the button. Returns whether it could do something. */
  trigger() {
    if (!this.#map || this.#button.disabled) return false;
    const { trackUserLocation, positionOptions } = this.#options;
    if (this.#state === "behind" || this.#state === "lost behind") {
      this.#set(this.#state === "behind" ? "following" : "lost");
      this.#go();
      this.fire("trackuserlocationstart");
      return true;
    }
    if (trackUserLocation && this.#state !== "off") {
      this.#stop();
      this.fire("trackuserlocationend");
      return true;
    }
    this.#set("waiting");
    const turn = ++this.#turn;
    const [found, failed] = [this.#found, this.#failed].map((act) => (given) => { if (turn === this.#turn) act.call(this, given); });
    if (trackUserLocation) {
      this.fire("trackuserlocationstart");
      this.#watch = this.#geolocation.watchPosition(found, failed, positionOptions);
    } else this.#geolocation.getCurrentPosition(found, failed, positionOptions);
    return true;
  }

  #found({ coords, timestamp }) {
    this.#last = coords;
    const place = new LngLat(coords.longitude, coords.latitude);
    if (this.#options.showUserLocation) {
      if (this.#options.showAccuracyCircle) this.#circle.setLngLat(place).addTo(this.#map);
      this.#dot.setLngLat(place).addTo(this.#map);
      this.#size();
    }
    const behind = this.#state === "behind" || this.#state === "lost behind";
    this.#set(behind ? "behind" : this.#options.trackUserLocation ? "following" : "off");
    if (!behind) this.#go();
    this.fire("geolocate", { coords, timestamp });
  }

  #failed({ code, message }) {
    if (code === REFUSED) {
      this.#stop();
      this.#refuse();
    } else if (this.#options.trackUserLocation) this.#set(this.#state.endsWith("behind") ? "lost behind" : "lost");
    else this.#set("off");
    // Unlike other errors, this one is no mistake of the page, so it is fine if nobody listens.
    if (this.listens("error")) this.fire("error", { code, message });
  }

  /** Shows all of the area where the person can be. */
  #go() {
    if (!this.#last) return;
    const { longitude, latitude, accuracy } = this.#last;
    this.#own = true;
    try {
      this.#map.fitBounds(new LngLat(longitude, latitude).toBounds(accuracy), this.#options.fitBoundsOptions);
    } finally {
      this.#own = false;
    }
  }

  #leave() {
    if (this.#state !== "following" && this.#state !== "lost") return;
    this.#set(this.#state === "following" ? "behind" : "lost behind");
    this.fire("trackuserlocationend");
  }

  #stop() {
    this.#turn++;
    if (this.#watch !== undefined) this.#geolocation.clearWatch(this.#watch);
    this.#watch = undefined;
    this.#last = undefined;
    this.#dot.remove();
    this.#circle.remove();
    this.#set("off");
  }

  #refuse() {
    Object.assign(this.#button, { disabled: true, title: "The location is not available", ariaLabel: "The location is not available" });
  }

  #set(state) {
    this.#state = state;
    for (const [name, looks] of Object.entries(LOOKS)) for (const look of looks) this.#button.classList.toggle(`mapboxgl-ctrl-geolocate-${look}`, name === state);
    if (this.#options.trackUserLocation) this.#button.ariaPressed = String(state !== "off");
  }

  /** The circle is as large on the map as on the earth. */
  #size() {
    if (!this.#last || !this.#map) return;
    const place = new LngLat(this.#last.longitude, this.#last.latitude);
    const { x, y } = this.#map.project(place);
    const meters = place.distanceTo(this.#map.unproject([x + 1, y]));
    const size = `${Math.ceil((2 * this.#last.accuracy) / meters)}px`;
    Object.assign(this.#circle.getElement().style, { width: size, height: size });
  }
}
