// What a map says to people. A page can give other words for these names, with the option `locale`.

const IS_MAC = navigator.userAgent.includes("Mac");

export const WORDS = {
  "AttributionControl.ToggleAttribution": "Show or hide the credits",
  "FullscreenControl.Enter": "Full screen",
  "FullscreenControl.Exit": "Leave full screen",
  "GeolocateControl.FindMyLocation": "Find my location",
  "GeolocateControl.LocationNotAvailable": "The location is not available",
  "Map.Title": "Map",
  "Marker.Title": "Map marker",
  "NavigationControl.ResetBearing": "Put north on top",
  "NavigationControl.ZoomIn": "Zoom in",
  "NavigationControl.ZoomOut": "Zoom out",
  "Popup.Close": "Close popup",
  "ScaleControl.Feet": "ft",
  "ScaleControl.Meters": "m",
  "ScaleControl.Kilometers": "km",
  "ScaleControl.Miles": "mi",
  "ScaleControl.NauticalMiles": "nm",
  "ScrollZoomBlocker.CtrlMessage": "Hold Ctrl and scroll to zoom the map",
  "ScrollZoomBlocker.CmdMessage": "Hold ⌘ and scroll to zoom the map",
  "TouchPanBlocker.Message": "Use two fingers to move the map",
};

/** The key that people hold to zoom a map with the wheel while the page keeps the wheel for itself. */
export const [ZOOM_KEY, ZOOM_WORDS] = IS_MAC ? ["metaKey", "ScrollZoomBlocker.CmdMessage"] : ["ctrlKey", "ScrollZoomBlocker.CtrlMessage"];
