// What a page gets: `import rhumb from "./index.js"`, or `import { Map } from "./index.js"`.

import { AJAXError } from "./ajax_error.js";
import { AttributionControl } from "./attribution_control.js";
import { supported } from "./canvas.js";
import * as clock from "./clock.js";
import { Evented } from "./events.js";
import { FreeCameraOptions, MercatorCoordinate } from "./free_camera.js";
import { FullscreenControl } from "./fullscreen_control.js";
import { GeolocateControl } from "./geolocate_control.js";
import { LngLat } from "./lng_lat.js";
import { LngLatBounds } from "./lng_lat_bounds.js";
import { LogoControl } from "./logo_control.js";
import { Map } from "./map.js";
import { Marker } from "./marker.js";
import { NavigationControl } from "./navigation_control.js";
import * as page from "./page_settings.js";
import { Point } from "./point.js";
import { Popup } from "./popup.js";
import { addProtocol, removeProtocol } from "./protocols.js";
import { ScaleControl } from "./scale_control.js";
import { TerrainControl } from "./terrain_control.js";
import { version } from "./version.js";

const { default: clearStorage, ...settings } = page;
const all = {
  addProtocol, AJAXError, AttributionControl, Evented, FreeCameraOptions, FullscreenControl, GeolocateControl, LngLat,
  LngLatBounds, LogoControl, Map, Marker, MercatorCoordinate, NavigationControl, Point, Popup, removeProtocol, ScaleControl,
  TerrainControl, supported, version, ...settings, ...clock, accessToken: "", baseApiUrl: "", clearStorage,
};
for (const [name, get, set] of [
  ["workerCount", page.getWorkerCount, page.setWorkerCount],
  ["maxParallelImageRequests", page.getMaxParallelImageRequests, page.setMaxParallelImageRequests],
  ["workerUrl", page.getWorkerUrl, page.setWorkerUrl],
]) Object.defineProperty(all, name, { get, set, enumerable: true });

export { addProtocol, AJAXError, AttributionControl, Evented, FreeCameraOptions, FullscreenControl, GeolocateControl, LngLat, LngLatBounds, LogoControl, Map, Marker, MercatorCoordinate, NavigationControl, Point, Popup, removeProtocol, ScaleControl, TerrainControl, supported, version };
export * from "./clock.js";
export * from "./page_settings.js";
export default all;
