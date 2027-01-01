/** Calls and values for a page that has nothing to do here: no web workers, no storage, no plugins. */

/** How many units one side of a tile is cut into. */
export const EXTENT: number;
export const config: { MAX_PARALLEL_IMAGE_REQUESTS: number; MAX_PARALLEL_IMAGE_REQUESTS_PER_FRAME: number; MAX_TILE_CACHE_ZOOM_LEVELS: number; WORKER_URL: string };

export function getVersion(): string;
export function prewarm(): void;
export function clearPrewarmedResources(): void;
export function getWorkerCount(): number;
export function setWorkerCount(count: number): void;
export function getWorkerUrl(): string;
export function setWorkerUrl(url: string): void;
export function getMaxParallelImageRequests(): number;
export function setMaxParallelImageRequests(count: number): void;
export function importScriptInWorkers(url: string): Promise<void>;
/** Right-to-left labels are drawn by the library itself, so nothing is downloaded. */
export function setRTLTextPlugin(url: string, callbackOrLazy?: boolean | ((error: Error | null) => void), lazy?: boolean): Promise<void>;
export function getRTLTextPluginStatus(): string;
/** Rejects with an error: custom source types are not supported yet. */
export function addSourceType(name: string, SourceClass: any): Promise<void>;
export function addProjection(name: string, projection?: any): void;
export function removeProjection(name: string): void;
