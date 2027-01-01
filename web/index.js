// What a page gets: `import rhumb from "./index.js"`, or `import { Map } from "./index.js"`.

import { AttributionControl } from "./attribution_control.js";
import { supported } from "./canvas.js";
import { isTimeFrozen, now, restoreNow, setNow } from "./clock.js";
import { Evented } from "./events.js";
import { FreeCameraOptions, MercatorCoordinate } from "./free_camera.js";
import { FullscreenControl } from "./fullscreen_control.js";
import { GeolocateControl } from "./geolocate_control.js";
import { LngLat } from "./lng_lat.js";
import { LngLatBounds } from "./lng_lat_bounds.js";
import { Map } from "./map.js";
import { Marker } from "./marker.js";
import { NavigationControl } from "./navigation_control.js";
import { addProjection, addSourceType, clearPrewarmedResources, clearStorage, config, EXTENT, getMaxParallelImageRequests, getRTLTextPluginStatus, getVersion, getWorkerCount, getWorkerUrl, importScriptInWorkers, prewarm, removeProjection, setMaxParallelImageRequests, setRTLTextPlugin, setWorkerCount, setWorkerUrl } from "./page_settings.js";
import { Point } from "./point.js";
import { Popup } from "./popup.js";
import { ScaleControl } from "./scale_control.js";
import { version } from "./version.js";

const all = {
  addProjection, addSourceType, AttributionControl, clearPrewarmedResources, clearStorage, config, EXTENT, Evented, FreeCameraOptions, FullscreenControl, GeolocateControl,
  getMaxParallelImageRequests, getRTLTextPluginStatus, getVersion, getWorkerCount, getWorkerUrl, importScriptInWorkers, isTimeFrozen, LngLat, LngLatBounds, Map, Marker, MercatorCoordinate,
  NavigationControl, now, Point, Popup, prewarm, removeProjection, restoreNow, ScaleControl, setMaxParallelImageRequests, setNow, setRTLTextPlugin, setWorkerCount, setWorkerUrl, supported, version, accessToken: "", baseApiUrl: "" };
for (const [name, get, set] of [["workerCount", getWorkerCount, setWorkerCount], ["maxParallelImageRequests", getMaxParallelImageRequests, setMaxParallelImageRequests], ["workerUrl", getWorkerUrl, setWorkerUrl]]) Object.defineProperty(all, name, { get, set, enumerable: true });
export { addProjection, addSourceType, AttributionControl, clearPrewarmedResources, config, EXTENT, Evented, FreeCameraOptions, FullscreenControl, GeolocateControl, getMaxParallelImageRequests, getRTLTextPluginStatus, getVersion, getWorkerCount, getWorkerUrl, importScriptInWorkers, isTimeFrozen, LngLat, LngLatBounds, Map, Marker, MercatorCoordinate, NavigationControl, now, Point, Popup, prewarm, removeProjection, restoreNow, ScaleControl, setMaxParallelImageRequests, setNow, setRTLTextPlugin, setWorkerCount, setWorkerUrl, supported, version };
export default all;
