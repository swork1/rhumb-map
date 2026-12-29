import { controlButton } from "./control_button.js";
import { element } from "./element.js";
import { Evented } from "./events.js";
import { LngLat } from "./lng_lat.js";
import { Marker } from "./marker.js";

const OPTIONS = { positionOptions: { enableHighAccuracy: false, timeout: 6000 }, fitBoundsOptions: { maxZoom: 15 }, trackUserLocation: false, followUserLocation: true,
  showAccuracyCircle: true, showUserLocation: true, showUserHeading: false, showButton: true, geolocation: undefined };
const REFUSED = 1; // the code of the browser when the person says no
/** The class of the button for each state. The names of the states are those that pages know. */
const LOOKS = {
  OFF: "", WAITING_ACTIVE: "waiting", ACTIVE_LOCK: "active", ACTIVE_ERROR: "active-error",
  // The map went somewhere else, and the dot still follows.
  BACKGROUND: "background", BACKGROUND_ERROR: "background-error",
};
const OWN = { geolocateSource: true }; // in the events of a movement that is no reason to stop following

/**
 * A button that shows where the person is. With `trackUserLocation` it follows them, until they move the map or press it again.
 * It tells `ready`, `geolocate`, `error`, `trackuserlocationstart` and `trackuserlocationend`.
 *
 * What starts with `_` is not promised, but pages use it: they read or set the state, or put a function of their own in place of one here.
 * So it is always called by its name.
 */
export class GeolocateControl extends Evented {
  #options;
  #geolocation;
  #map;
  #box;
  #dot;
  #circle;
  #state = "OFF";
  #watch; // the number of the browser for what follows the person
  #turn = 0; // answers to an older question do nothing
  #shown; // what the dot and the circle show
  #heading; // of the device, in degrees clockwise from north
  #compass; // the event that tells it, once somebody listens
  #turned = (event) => this._onDeviceOrientation(event);
  #left = (event) => { if (!event.geolocateSource) this.#leave(); };
  #sized = () => this.#size();
  _geolocateButton;
  _lastKnownPosition;

  constructor(options = {}) {
    super();
    this.#options = { ...OPTIONS, ...options };
    for (const name of Object.keys(options)) if (!(name in OPTIONS)) console.warn(`Rhumb Map: not supported yet: the option "${name}" of finding the person`);
    this.#geolocation = this.#options.geolocation ?? navigator.geolocation;
  }

  onAdd(map) {
    this.#map = map;
    this.#box = element("div", "mapboxgl-ctrl mapboxgl-ctrl-group");
    this.#box.hidden = !this.#options.showButton;
    this._geolocateButton = controlButton(this.#box, "mapboxgl-ctrl-geolocate", map._getUIString("GeolocateControl.FindMyLocation"), () => this.trigger());
    if (this.#options.trackUserLocation) this._geolocateButton.ariaPressed = "false";
    // Browsers only tell pages with a safe connection.
    if (!this.#geolocation) this.#refuse();
    const dot = element("div", "mapboxgl-user-location-dot");
    element("div", "mapboxgl-user-location-heading", dot);
    this.#dot = new Marker({ element: dot, rotationAlignment: "map" });
    this.#circle = new Marker({ element: element("div", "mapboxgl-user-location-accuracy-circle") });
    // A drag or the wheel can take over while this moves the map, without another start of a movement.
    for (const type of ["movestart", "dragstart", "wheel"]) map.on(type, this.#left);
    for (const type of ["zoom", "resize"]) map.on(type, this.#sized);
    queueMicrotask(() => { if (this.#map === map) this.fire("ready"); });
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
    if (!this.#map || this._geolocateButton.disabled) return false;
    const { trackUserLocation, positionOptions } = this.#options;
    if (this.#follow()) return true;
    if (trackUserLocation && this.#state !== "OFF") {
      this.#stop();
      this.fire("trackuserlocationend");
      return true;
    }
    this._watchState = "WAITING_ACTIVE";
    const turn = ++this.#turn;
    const [found, failed] = ["_onSuccess", "_onError"].map((name) => (given) => { if (turn === this.#turn) this[name](given); });
    if (trackUserLocation) {
      this.#listen();
      this.#watch = this.#geolocation.watchPosition(found, failed, positionOptions);
    } else this.#geolocation.getCurrentPosition(found, failed, positionOptions);
    return true;
  }

  /** Whether the map goes along with the person. A press on the button always goes to them. */
  setFollowUserLocation(follow = true) {
    this.#options.followUserLocation = follow;
    if (follow) this.#follow(); else this.#leave();
    return this;
  }

  setShowUserLocation(show = true) { return this.#show("showUserLocation", show); }
  setShowAccuracyCircle(show = true) { return this.#show("showAccuracyCircle", show); }
  /** Shows with an arrow where the device points, while the map tracks the person. */
  setShowUserHeading(show = true) { return this.#show("showUserHeading", show); }
  setFitBoundsOptions(options = OPTIONS.fitBoundsOptions) { this.#options.fitBoundsOptions = options; return this; }

  get _watchState() { return this.#state; }
  set _watchState(state) {
    this.#state = state;
    for (const [name, look] of Object.entries(LOOKS)) if (look) this._geolocateButton?.classList.toggle(`mapboxgl-ctrl-geolocate-${look}`, name === state);
    if (this.#options.trackUserLocation && this._geolocateButton) this._geolocateButton.ariaPressed = String(state !== "OFF");
  }

  _setWatchState(state) { this._watchState = state; }

  _onSuccess(position) {
    this._lastKnownPosition = position;
    const first = this.#state === "WAITING_ACTIVE";
    const { trackUserLocation, followUserLocation } = this.#options;
    const behind = this.#state.startsWith("BACKGROUND");
    this._watchState = !trackUserLocation ? "OFF" : behind || !followUserLocation ? "BACKGROUND" : "ACTIVE_LOCK";
    if (this.#options.showUserLocation) this._updateMarker(position);
    if (!behind && followUserLocation) this._updateCamera(position);
    if (first && trackUserLocation) this.fire("trackuserlocationstart");
    this.fire("geolocate", { coords: position.coords, timestamp: position.timestamp });
  }

  _onError({ code, message }) {
    if (code === REFUSED) {
      this.#stop();
      this.#refuse();
    } else if (this.#options.trackUserLocation) this._watchState = this.#state.startsWith("BACKGROUND") ? "BACKGROUND_ERROR" : "ACTIVE_ERROR";
    else this._watchState = "OFF";
    // Unlike other errors, this one is no mistake of the page, so it is fine if nobody listens.
    if (this.listens("error")) this.fire("error", { code, message });
  }

  /** Shows all of the area where the person can be. */
  _updateCamera({ coords: { longitude, latitude, accuracy } }) {
    this.#map.fitBounds(new LngLat(longitude, latitude).toBounds(accuracy), { bearing: this.#map.getBearing(), ...this.#options.fitBoundsOptions }, OWN);
  }

  _updateMarker(position) {
    if (!position || !this.#map) return this.#hide();
    this.#shown = position.coords;
    const place = new LngLat(this.#shown.longitude, this.#shown.latitude);
    for (const [marker, shows] of [[this.#circle, this.#options.showAccuracyCircle], [this.#dot, true]]) {
      if (!shows) marker.remove();
      // What is there already only has to move.
      else if (marker.setLngLat(place).getElement().parentNode === null) marker.addTo(this.#map);
    }
    this.#size();
    this._updateMarkerRotation();
  }

  #hide() {
    this.#shown = undefined;
    this.#dot?.remove();
    this.#circle?.remove();
  }

  _updateMarkerRotation() {
    const shows = this.#options.showUserHeading && this.#heading !== undefined;
    this.#dot?.getElement().classList.toggle("mapboxgl-user-location-show-heading", shows);
    this.#dot?.setRotation(shows ? this.#heading : 0);
  }

  _onDeviceOrientation({ webkitCompassHeading, alpha, absolute }) {
    // Apple tells it clockwise. The others tell it the other way around, and not all of them know where north is.
    if (Number.isFinite(webkitCompassHeading)) this.#heading = webkitCompassHeading;
    else if (absolute && Number.isFinite(alpha)) this.#heading = 360 - alpha;
    else return;
    this._updateMarkerRotation();
  }

  #show(what, show) {
    this.#options[what] = show;
    if (!this.#map) return this;
    if (this.#watch !== undefined) this.#listen();
    if (this.#options.showUserLocation && this._lastKnownPosition) this._updateMarker(this._lastKnownPosition); else this.#hide();
    return this;
  }

  /** Hears where the device points. iPhones ask the person first, and only right after a press. */
  async #listen() {
    if (!this.#options.showUserHeading || this.#compass || !window.DeviceOrientationEvent) return;
    this.#compass = "ondeviceorientationabsolute" in window ? "deviceorientationabsolute" : "deviceorientation";
    try {
      if (await DeviceOrientationEvent.requestPermission?.() === "denied") return;
    } catch { return; }
    if (this.#compass) window.addEventListener(this.#compass, this.#turned);
  }

  /** Goes back to a person that the map left. Returns whether it had. */
  #follow() {
    if (!this.#state.startsWith("BACKGROUND")) return false;
    this._watchState = this.#state === "BACKGROUND" ? "ACTIVE_LOCK" : "ACTIVE_ERROR";
    if (this._lastKnownPosition) this._updateCamera(this._lastKnownPosition);
    this.fire("trackuserlocationstart");
    return true;
  }

  #leave() {
    if (this.#state !== "ACTIVE_LOCK" && this.#state !== "ACTIVE_ERROR") return;
    this._watchState = this.#state === "ACTIVE_LOCK" ? "BACKGROUND" : "BACKGROUND_ERROR";
    this.fire("trackuserlocationend");
  }

  #stop() {
    this.#turn++;
    if (this.#watch !== undefined) this.#geolocation.clearWatch(this.#watch);
    if (this.#compass) window.removeEventListener(this.#compass, this.#turned);
    this.#watch = this.#compass = this.#heading = this._lastKnownPosition = undefined;
    this.#hide();
    this._watchState = "OFF";
  }

  #refuse() {
    const says = this.#map._getUIString("GeolocateControl.LocationNotAvailable");
    Object.assign(this._geolocateButton, { disabled: true, title: says, ariaLabel: says });
  }

  /** The circle is as large on the map as on the earth. */
  #size() {
    if (!this.#shown || !this.#map) return;
    const place = new LngLat(this.#shown.longitude, this.#shown.latitude);
    const { x, y } = this.#map.project(place);
    const meters = place.distanceTo(this.#map.unproject([x + 1, y]));
    const size = `${Math.ceil((2 * this.#shown.accuracy) / meters)}px`;
    Object.assign(this.#circle.getElement().style, { width: size, height: size });
  }
}
