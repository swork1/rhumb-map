// Calls of a page that have nothing to do here: no web workers, no storage, no plugins.
import { warn } from "./moves.js";
import { version } from "./version.js";
export const EXTENT = 8192;
export const config = { MAX_PARALLEL_IMAGE_REQUESTS: 16, MAX_PARALLEL_IMAGE_REQUESTS_PER_FRAME: 8, MAX_TILE_CACHE_ZOOM_LEVELS: 5, WORKER_URL: "" };
let workerCount = 1;
const warned = new Set();
const warnOnce = (what) => {
  if (!warned.has(what)) { warned.add(what); warn(what); }
};
export function getVersion() { return version; }
export function prewarm() {}
export function clearPrewarmedResources() {}
export function getWorkerCount() { return workerCount; }
export function setWorkerCount(count) { workerCount = count; }
export function getWorkerUrl() { return config.WORKER_URL; }
export function setWorkerUrl(url) { config.WORKER_URL = url; }
export function getMaxParallelImageRequests() { return config.MAX_PARALLEL_IMAGE_REQUESTS; }
export function setMaxParallelImageRequests(count) { config.MAX_PARALLEL_IMAGE_REQUESTS = count; }
export function importScriptInWorkers(url) { warnOnce("importScriptInWorkers"); return Promise.resolve(); }
export function setRTLTextPlugin(url, callbackOrLazy) {
  warnOnce("joined right-to-left scripts");
  if (typeof callbackOrLazy === "function") setTimeout(() => callbackOrLazy(null), 0);
  return Promise.resolve();
}
export function getRTLTextPluginStatus() { return "deferred"; }
export function addSourceType(name, SourceClass) { return Promise.reject(new Error("custom source types are not supported yet")); }
export function addProjection() { warnOnce("addProjection"); }
export function removeProjection() { warnOnce("removeProjection"); }
export default function clearStorage(callback) { setTimeout(() => callback?.(null), 0); }
