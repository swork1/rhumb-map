// What a map says to people. A page can give other words for these names, with the option `locale`.

const IS_MAC = navigator.userAgent.includes("Mac");


/** The key that people hold to zoom a map with the wheel while the page keeps the wheel for itself. */
export const [ZOOM_KEY, ZOOM_WORDS] = IS_MAC ? ["metaKey", "ScrollZoomBlocker.CmdMessage"] : ["ctrlKey", "ScrollZoomBlocker.CtrlMessage"];
