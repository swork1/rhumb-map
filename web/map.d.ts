// The map: how a page makes one, what it can ask of it, and what it hears.

import type { AttributionControlOptions, ControlPosition, IControl } from "./controls.js";
import { Evented } from "./events.js";
import type { FreeCameraOptions, LngLat, LngLatBounds, LngLatBoundsLike, LngLatLike, Point, PointLike } from "./places.js";
import type {
  ExpressionSpecification, FeatureIdentifier, FilterSpecification, FogSpecification, GeoJSONFeature, LayerSpecification, LightSpecification, SkySpecification, Source, SourceLayerSpecification, SourceSpecification,
  StyleSpecification, TerrainSpecification,
} from "./style.js";

/** Room at the edges, in pixels. */
export interface PaddingOptions { top?: number; right?: number; bottom?: number; left?: number }
export interface CameraOptions {
  center?: LngLatLike; zoom?: number;
  /** Which way is up on the screen, in degrees clockwise from north. */
  bearing?: number;
  /** How far the map is tilted, in degrees. */
  pitch?: number;
  /** How far the screen is rolled around its middle, in degrees. */
  roll?: number;
  /** How high the center point is, in meters above sea level. */
  elevation?: number;
  /** Room that stays free at the edges. */
  padding?: number | PaddingOptions;
}
export interface AnimationOptions {
  /** In milliseconds. */
  duration?: number;
  /** Takes how much of the time is over, from 0 to 1, and returns how much of the way is done. */
  easing?: (time: number) => number;
  /** How far from the middle of the map the place comes, in pixels. */
  offset?: PointLike;
  /** `false` goes there at once. */
  animate?: boolean;
  /** Moves also for people who ask their device for less movement. */
  essential?: boolean;
}
export interface EaseToOptions extends CameraOptions, AnimationOptions { around?: LngLatLike }
export interface FlyToOptions extends CameraOptions, AnimationOptions { curve?: number; speed?: number; screenSpeed?: number; minZoom?: number; maxDuration?: number }
export interface CameraForBoundsOptions { padding?: number | PaddingOptions; offset?: PointLike; maxZoom?: number; bearing?: number; pitch?: number }
/** `linear` goes straight there, instead of zooming out and in again. */
export interface FitBoundsOptions extends CameraForBoundsOptions, AnimationOptions { linear?: boolean; curve?: number; speed?: number; screenSpeed?: number; maxDuration?: number }

export interface RequestParameters extends RequestInit { url?: string }
export type ResourceType = "Style" | "Source" | "Tile" | "Glyphs" | "SpriteJSON" | "SpriteImage" | "Image";
/** Can return another address for a download, and more of what `fetch` takes. */
export type RequestTransformFunction = (url: string, kind: ResourceType) => RequestParameters | undefined | void | Promise<RequestParameters | undefined | void>;

export interface ProtocolRequest {
  url: string;
  type: "json" | "arrayBuffer" | "image";
  headers?: { [name: string]: string };
}
export interface ProtocolResponse {
  /** Bytes, a text, or for JSON a value. A tile without data is a tile that is not there. */
  data?: ArrayBuffer | ArrayBufferView | Blob | string | object;
  cacheControl?: string;
  expires?: Date | string;
}
/** Loads an address of a protocol that a page added with `addProtocol`. */
export type ProtocolLoad = (request: ProtocolRequest, abortController: AbortController) => ProtocolResponse | Promise<ProtocolResponse>;
/** Adds `load` for `name://` addresses, for every map on the page. */
export function addProtocol(name: string, load: ProtocolLoad): void;
export function removeProtocol(name: string): void;

/** An error from a download that a server answered with an HTTP error. */
export class AJAXError extends Error {
  constructor(status: number, statusText: string, url: string, body: Blob);
  status: number;
  statusText: string;
  url: string;
  body: Blob;
}

export interface MapOptions {
  /** An element, or its id. */
  container: string | HTMLElement;
  /** A style, or its address. */
  style?: string | StyleSpecification;
  center?: LngLatLike; zoom?: number; bearing?: number; pitch?: number; roll?: number; elevation?: number;
  /** Whether the elevation of the center point follows the ground, or stays where it is. */
  centerClampedToGround?: boolean;
  /** Whether the edges of the ground hang down to hide gaps between tiles: `"auto"` (the usual) or `"none"`. */
  terrainSkirtLength?: "auto" | "none";
  bounds?: LngLatBoundsLike; fitBoundsOptions?: CameraForBoundsOptions;
  minZoom?: number | null; maxZoom?: number | null; minPitch?: number | null; maxPitch?: number | null;
  maxBounds?: LngLatBoundsLike | null; renderWorldCopies?: boolean;
  /** `false` leaves out all that moves the map with the mouse, fingers and keys. */
  interactive?: boolean;
  dragPan?: boolean | DragPanOptions; scrollZoom?: boolean | Around; doubleClickZoom?: boolean; dragRotate?: boolean; rollEnabled?: boolean; keyboard?: boolean; boxZoom?: boolean; touchZoomRotate?: boolean | Around; touchPitch?: boolean;
  /** Leaves the wheel and one finger to the page. */
  cooperativeGestures?: boolean;
  pitchWithRotate?: boolean; pitchRotateKey?: "Control" | "Alt" | "Shift" | "Meta"; bearingSnap?: number; clickTolerance?: number;
  attributionControl?: boolean | AttributionControlOptions; customAttribution?: string | string[];
  /** Keeps the place in the address of the page. A text is its name there. */
  hash?: boolean | string;
  /** Other words for what the map says. */
  locale?: { [name: string]: string };
  localFontFamily?: string; localIdeographFontFamily?: string; crossSourceCollisions?: boolean; fadeDuration?: number;
  transformRequest?: RequestTransformFunction; globalState?: { [name: string]: any };
  projection?: string | { type?: string | any[]; name?: string } | null;
  antialias?: boolean; pixelRatio?: number; preserveDrawingBuffer?: boolean; failIfMajorPerformanceCaveat?: boolean; trackResize?: boolean; respectPrefersReducedMotion?: boolean;
  /** The step that zoom snaps to, or `0` for continuous zoom. */
  zoomSnap?: number;
  /** Where the grid of `zoomSnap` starts. */
  zoomSnapOffset?: number;
  /** Degrees the map turns per pixel of horizontal drag. */
  rotateSpeed?: number;
  /** Degrees the map tilts per pixel of vertical drag. */
  pitchSpeed?: number;
  /** Whether the wheel and two fingers act around the middle of the map by default. */
  aroundCenter?: boolean;
  /** Overrides whether the browser asks for less motion: `true` moves less, `false` moves smoothly, `undefined` follows the browser. */
  reduceMotion?: boolean;
  /** The largest width and height of the canvas, in pixels. */
  maxCanvasSize?: [number, number];
  /** Attributes for the WebGL2 context, merged with those of the map. */
  canvasContextAttributes?: WebGLContextAttributes;
  /** Limits the center and zoom after every change of the camera. */
  transformConstrain?: TransformConstrainFunction | null;
  /** Adjusts the camera of a movement before it is drawn. */
  transformCameraUpdate?: CameraUpdateTransformFunction | null;
  /** Whether tiles are asked for again when their cache lifetime ends. */
  refreshExpiredTiles?: boolean;
  validateStyle?: boolean;
  maxTileCacheSize?: number | null;
  maxTileCacheZoomLevels?: number;
  cancelPendingTileRequestsWhileZooming?: boolean;
  zoomLevelsToOverscale?: number;
  anisotropicFilterPitch?: number | null;
  /** No key, no logo, and no timing, metrics or test mode here. */
  accessToken?: string; maplibreLogo?: boolean; logoPosition?: ControlPosition; collectResourceTiming?: boolean; performanceMetricsCollection?: boolean; testMode?: boolean;
}

/** Limits the center and zoom that the map can take. */
export type TransformConstrainFunction = (lngLat: LngLat, zoom: number) => { center: LngLat; zoom: number };
/** Changes the camera of a movement before it is drawn. Fields left out stay as they are. */
export type CameraUpdateTransformFunction = (next: { center: LngLat; zoom: number; bearing: number; pitch: number; roll: number; elevation: number }) =>
  { center?: LngLat; zoom?: number; bearing?: number; pitch?: number; roll?: number; elevation?: number };

export type ImageLike = HTMLImageElement | HTMLCanvasElement | HTMLVideoElement | OffscreenCanvas | ImageBitmap | ImageData | { width: number; height: number; data: Uint8Array | Uint8ClampedArray };
export interface StyleImageMetadata { pixelRatio?: number; sdf?: boolean; stretchX?: [number, number][]; stretchY?: [number, number][]; content?: [number, number, number, number] }
export interface QueryRenderedFeaturesOptions { layers?: string[]; filter?: FilterSpecification }
export interface Interaction {
  type: keyof LayerEvents;
  target?: { layerId: string | string[] };
  filter?: FilterSpecification;
  handler: (event: any) => boolean | void;
}

export interface MapEvent<Original = undefined> { type: string; target: Map; originalEvent: Original }
interface Pointing<Original> extends MapEvent<Original> {
  point: Point;
  lngLat: LngLat;
  /** Keeps the map from moving or zooming because of this. */
  preventDefault(): void;
  readonly defaultPrevented: boolean;
  /** What was met, when the listener is for some layers only. */
  features?: GeoJSONFeature[];
}
export interface MapMouseEvent extends Pointing<MouseEvent> {}
export interface MapWheelEvent extends Pointing<WheelEvent> {}
export interface MapTouchEvent extends Pointing<TouchEvent> { points: Point[]; lngLats: LngLat[] }
/** `originalEvent` is there when a key, or a box drawn with Shift, moves the map. */
export interface MapMoveEvent extends MapEvent<Event | undefined> {}
export interface MapBoxZoomEvent extends MapEvent<Event> {}
export interface MapStyleDataEvent extends MapEvent { dataType: "style" }
export interface MapSourceDataEvent extends MapEvent {
  dataType: "source"; sourceId: string; readonly source: SourceSpecification; isSourceLoaded: boolean; sourceDataType?: "metadata" | "content" | "idle";
  tile?: { tileID: { canonical: { z: number; x: number; y: number } } };
}
export type MapDataEvent = MapStyleDataEvent | MapSourceDataEvent;
export interface ErrorEvent extends MapEvent { error: Error; sourceId?: string; tile?: { tileID: { canonical: { z: number; x: number; y: number } } } }

type Named<Names extends string, Told> = { [name in Names]: Told };
type PointingEvents = Named<"mousedown" | "mouseup" | "preclick" | "click" | "dblclick" | "mousemove" | "mouseover" | "mouseout" | "contextmenu", MapMouseEvent>
  & Named<"touchstart" | "touchmove" | "touchend" | "touchcancel", MapTouchEvent> & Named<"wheel", MapWheelEvent>;
/** The name of each event, and what its listeners get. */
export type MapEvents = PointingEvents
  & Named<"movestart" | "move" | "moveend" | "zoomstart" | "zoom" | "zoomend" | "rotatestart" | "rotate" | "rotateend" | "pitchstart" | "pitch" | "pitchend" | "rollstart" | "roll" | "rollend" | "dragstart" | "drag" | "dragend", MapMoveEvent>
  & Named<"boxzoomstart" | "boxzoomend" | "boxzoomcancel", MapBoxZoomEvent>
  & Named<"load" | "idle" | "renderstart" | "render" | "resize" | "remove" | "style.load" | "webglcontextrestored", MapEvent>
  & Named<"styledata" | "styledataloading", MapStyleDataEvent> & Named<"sourcedata" | "sourcedataloading", MapSourceDataEvent> & Named<"data" | "dataloading", MapDataEvent>
  & { error: ErrorEvent; styleimagemissing: MapEvent & { id: string }; webglcontextlost: MapEvent<WebGLContextEvent>;
    cooperativegestureprevented: MapEvent<WheelEvent | TouchEvent> & { gestureType: string }; terrain: MapEvent & { terrain: TerrainSpecification | null } };
/** The events of layers, such as `map.on("click", "roads", listener)`. */
export type LayerEvents = PointingEvents & Named<"mouseenter" | "mouseleave", MapMouseEvent>;

/** Something of a map that a page can turn on and off. */
export interface Switch { enable(): void; disable(): void; isEnabled(): boolean; isActive(): boolean }
type Around = { around?: "center" | "pointer" };
export interface DragPanOptions { linearity?: number; easing?: (t: number) => number; maxSpeed?: number; deceleration?: number }
export interface DragPanSwitch extends Switch { enable(options?: DragPanOptions): void }
export interface ScrollZoomSwitch extends Switch { enable(options?: Around): void; setZoomRate(rate: number): void; setWheelZoomRate(rate: number): void }
export interface DragRotateSwitch extends Switch {
  enablePitch(): void; disablePitch(): void; isPitchEnabled(): boolean;
  enableRotation(): void; disableRotation(): void; isRotationEnabled(): boolean;
}
export interface TouchZoomRotateSwitch extends Switch {
  enable(options?: Around): void;
  enableRotation(): void; disableRotation(): void; isRotationEnabled(): boolean;
  /** One finger that zooms right after a tap. */
  enableTapDragZoom(): void; disableTapDragZoom(): void; isTapDragZoomEnabled(): boolean;
}
export interface KeyboardSwitch extends DragRotateSwitch {
  enablePan(): void; disablePan(): void; isPanEnabled(): boolean;
  enableZoom(): void; disableZoom(): void; isZoomEnabled(): boolean;
  enableBearing(): void; disableBearing(): void; isBearingEnabled(): boolean;
}

/** Fields of `data` are in the events of the movement that a call makes. */
type EventData = object;

export class Map extends Evented<MapEvents> {
  constructor(options: MapOptions);
  readonly version: string;

  /** The listener only hears of what happens on the features of these layers. */
  on<Name extends keyof LayerEvents>(type: Name, layers: string | string[], listener: (this: this, event: LayerEvents[Name]) => void): this;
  on<Name extends keyof MapEvents>(type: Name, listener: (this: this, event: MapEvents[Name]) => void): this;
  on(type: string, listener: (this: this, event: any) => void): this;
  once<Name extends keyof LayerEvents>(type: Name, layers: string | string[], listener: (this: this, event: LayerEvents[Name]) => void): this;
  once<Name extends keyof MapEvents>(type: Name, listener: (this: this, event: MapEvents[Name]) => void): this;
  once(type: string, listener: (this: this, event: any) => void): this;
  once<Name extends keyof MapEvents>(type: Name): Promise<MapEvents[Name]>;
  once(type: string): Promise<any>;
  off<Name extends keyof LayerEvents>(type: Name, layers: string | string[], listener: (this: this, event: LayerEvents[Name]) => void): this;
  off<Name extends keyof MapEvents>(type: Name, listener: (this: this, event: MapEvents[Name]) => void): this;
  off(type: string, listener: (this: this, event: any) => void): this;
  addInteraction(id: string, options: Interaction): this;
  removeInteraction(id: string): this;

  readonly dragPan: DragPanSwitch;
  readonly scrollZoom: ScrollZoomSwitch;
  readonly doubleClickZoom: Switch;
  readonly dragRotate: DragRotateSwitch;
  readonly touchZoomRotate: TouchZoomRotateSwitch;
  readonly touchPitch: Switch;
  readonly keyboard: KeyboardSwitch;
  readonly boxZoom: Switch;
  /** Only on a map that is `interactive`. */
  readonly cooperativeGestures?: Omit<Switch, "isActive">;
  getCooperativeGestures(): boolean;
  setCooperativeGestures(on: boolean): this;

  getCanvas(): HTMLCanvasElement;
  getCanvasContainer(): HTMLElement;
  getContainer(): HTMLElement;
  getPixelRatio(): number;
  setPixelRatio(ratio?: number | null): this;
  redraw(): this;
  setTransformRequest(fn?: RequestTransformFunction): this;
  addControl(control: IControl, corner?: ControlPosition): this;
  removeControl(control: IControl): this;
  hasControl(control: IControl): boolean;
  /** The credits that the style and its map files want to be shown, as HTML that nobody checked. */
  getCredits(): string[];
  resize(): this;
  remove(): void;
  triggerRepaint(): void;
  /** Whether the map draws again and again, also when nothing changes. */
  repaint: boolean;
  /** Lines that help to make a page: where the padding ends, how much room icons and words take, and where the tiles are. */
  showPadding: boolean;
  showCollisionBoxes: boolean;
  showTileBoundaries: boolean;
  /** Colors each pixel by how often it was drawn: black none, white eight or more. */
  showOverdrawInspector: boolean;
  /** How long words and icons take to come or go, in milliseconds. */
  getFadeDuration(): number;
  setFadeDuration(duration: number): this;
  getAnisotropicFilterPitch(): number;
  setAnisotropicFilterPitch(pitch?: number | null): this;

  isMoving(): boolean;
  isZooming(): boolean;
  isRotating(): boolean;
  loaded(): boolean;
  /** Whether nothing moves, comes or changes any more. */
  idle(): boolean;
  isStyleLoaded(): boolean;
  /** Whether all of a source that can be seen is here, or cannot be had. */
  isSourceLoaded(id: string): boolean | undefined;
  areTilesLoaded(): boolean;

  getCenter(): LngLat;
  setCenter(center: LngLatLike, data?: EventData): this;
  getZoom(): number;
  setZoom(zoom: number, data?: EventData): this;
  getBearing(): number;
  setBearing(bearing: number, data?: EventData): this;
  getPitch(): number;
  setPitch(pitch: number, data?: EventData): this;
  getRoll(): number;
  setRoll(roll: number, data?: EventData): this;
  getPadding(): Required<PaddingOptions>;
  setPadding(padding: number | PaddingOptions, data?: EventData): this;
  getBounds(): LngLatBounds;
  getMinZoom(): number;
  setMinZoom(zoom?: number | null): this;
  getMaxZoom(): number;
  setMaxZoom(zoom?: number | null): this;
  getZoomSnap(): number;
  setZoomSnap(snap: number): this;
  getZoomSnapOffset(): number;
  setZoomSnapOffset(offset: number): this;
  setTransformConstrain(fn?: TransformConstrainFunction | null): this;
  setTransformCameraUpdate(fn?: CameraUpdateTransformFunction | null): this;
  getMinPitch(): number;
  setMinPitch(pitch?: number | null): this;
  getMaxPitch(): number;
  setMaxPitch(pitch?: number | null): this;
  /** The area that the map stays in. */
  getMaxBounds(): LngLatBounds | null;
  setMaxBounds(area?: LngLatBoundsLike | null): this;
  getRenderWorldCopies(): boolean;
  setRenderWorldCopies(copies?: boolean | null): this;
  /** How many degrees the map shows from top to bottom. */
  getVerticalFieldOfView(): number;
  /** How many degrees the map shows from left to right. */
  getHorizontalFieldOfView(): number;
  setVerticalFieldOfView(angle?: number | null, data?: EventData): this;
  /** How high the ground is where the camera looks, in meters as it is drawn. */
  getCameraTargetElevation(): number;
  /** How high the middle of the screen is drawn, in meters above sea level. */
  getCenterElevation(): number;
  setCenterElevation(elevation: number, data?: EventData): this;
  /** Whether the middle of the screen follows the ground. */
  getCenterClampedToGround(): boolean;
  setCenterClampedToGround(centerClampedToGround: boolean): void;
  getFreeCameraOptions(): FreeCameraOptions;
  setFreeCameraOptions(camera: FreeCameraOptions, data?: EventData): this;
  calculateCameraOptionsFromTo(from: LngLatLike, fromHeight: number, to: LngLatLike, toHeight: number): { center: LngLat; zoom: number; bearing: number; pitch: number };

  jumpTo(options: CameraOptions, data?: EventData): this;
  easeTo(options: EaseToOptions, data?: EventData): this;
  /** Zooms out, goes there, and zooms in again. */
  flyTo(options: FlyToOptions, data?: EventData): this;
  panTo(center: LngLatLike, options?: EaseToOptions, data?: EventData): this;
  /** Shows what is so many pixels to the right and down. */
  panBy(by: PointLike, options?: EaseToOptions, data?: EventData): this;
  zoomTo(zoom: number, options?: EaseToOptions, data?: EventData): this;
  zoomIn(options?: EaseToOptions, data?: EventData): this;
  zoomOut(options?: EaseToOptions, data?: EventData): this;
  rotateTo(bearing: number, options?: EaseToOptions, data?: EventData): this;
  resetNorth(options?: EaseToOptions, data?: EventData): this;
  resetNorthPitch(options?: EaseToOptions, data?: EventData): this;
  /** Puts north on top if that is close. */
  snapToNorth(options?: EaseToOptions, data?: EventData): this;
  /** Goes to where all of an area can be seen. Hills and `roll` are not taken into account. */
  fitBounds(area: LngLatBoundsLike, options?: FitBoundsOptions, data?: EventData): this;
  fitScreenCoordinates(from: PointLike, to: PointLike, bearing: number, options?: FitBoundsOptions, data?: EventData): this;
  /** Where to go to see all of an area, or nothing when the padding leaves no room for it. */
  cameraForBounds(area: LngLatBoundsLike, options?: CameraForBoundsOptions): { center: LngLat; zoom: number; bearing: number; pitch?: number } | undefined;
  /** The map stays where it is now. */
  stop(): this;
  /** Where a place on the earth is on the map, in pixels of the page. */
  project(place: LngLatLike): Point;
  unproject(point: PointLike): LngLat;
  /** Whether a point of the screen shows ground and not sky. */
  isPointOnSurface(point: PointLike): boolean;

  /** `globalState` has values for `["global-state", name]`. */
  setStyle(style: string | StyleSpecification, options?: { globalState?: { [name: string]: any } }): this;
  getStyle(): StyleSpecification;
  addSource(id: string, source: SourceSpecification): this;
  /** Say which source it is, as in `getSource<GeoJSONSource>("places")`. */
  getSource<Kind extends Source = Source>(id: string): Kind | undefined;
  removeSource(id: string): this;
  /** Downloads the tiles of a source again, all of them or only those given. */
  refreshTiles(sourceId: string, tileIds?: { x: number; y: number; z: number }[]): this;
  /** Custom layers get the projection matrices, nearZ, farZ and fov, without shaderData, getProjectionData or renderTerrainHeightMap. */
  /** `before` is the id of the layer that comes on top of it. Its source can be written in the layer. */
  addLayer(layer: LayerSpecification | (Omit<SourceLayerSpecification, "source"> & { source: SourceSpecification }), before?: string): this;
  getLayer(id: string): LayerSpecification | undefined;
  getLayersOrder(): string[];
  moveLayer(id: string, before?: string): this;
  removeLayer(id: string): this;
  setLayerZoomRange(id: string, least: number, most: number): this;
  getFilter(id: string): FilterSpecification | undefined;
  setFilter(id: string, filter?: FilterSpecification | null): this;
  getPaintProperty(id: string, name: string): any;
  setPaintProperty(id: string, name: string, value: ExpressionSpecification | any): this;
  getLayoutProperty(id: string, name: string): any;
  setLayoutProperty(id: string, name: string, value: ExpressionSpecification | any): this;
  getLayerProperty(id: string, name: string): any;
  setLayerProperty(id: string, name: string, value: ExpressionSpecification | any): this;
  /** Where the heights of the ground come from, or nothing for flat ground. */
  setTerrain(terrain?: TerrainSpecification | null): this;
  getTerrain(): TerrainSpecification | null;
  /** How high the ground is at a place, in meters. `null` when that is not known yet, or the ground is flat. */
  queryTerrainElevation(place: LngLatLike, options?: { exaggerated?: boolean }): number | null;
  setSky(sky?: SkySpecification | null): this;
  getSky(): SkySpecification | undefined;
  setFog(fog?: FogSpecification | null): this;
  getFog(): FogSpecification | null;
  setLight(light?: LightSpecification | null): this;
  getLight(): LightSpecification | undefined;
  setTransition(transition?: { duration?: number; delay?: number } | null): this;
  getTransition(): { duration: number; delay: number } | null;
  setProjection(projection?: string | { type?: string | any[]; name?: string } | null): this;
  getProjection(): { name?: string; type: string | any[] };
  setGlobalStateProperty(name: string, value: any): this;
  getGlobalState(): { [name: string]: any };
  /** What the page says about one feature, which paint settings use with `["feature-state", name]`. */
  setFeatureState(feature: FeatureIdentifier, state: { [name: string]: any }): this;
  getFeatureState(feature: FeatureIdentifier): { [name: string]: any };
  removeFeatureState(feature: Omit<FeatureIdentifier, "id"> & { id?: string | number }, name?: string): this;
  resetFeatureStates(source: Omit<FeatureIdentifier, "id">): this;
  /** Where the letters of words come from: an address with `{fontstack}` and `{range}`, or nothing for the fonts of the device. */
  setGlyphsUrl(url?: string | null): this;
  getGlyphsUrl(): string | null;
  setGlyphs(url?: string | null): this;
  getGlyphs(): string | null;
  setSprite(url?: string | { id: string; url: string }[] | null): this;
  getSprite(): { id: string; url: string }[];
  addSprite(id: string, url: string): this;
  removeSprite(id: string): this;

  addImage(name: string, image: ImageLike, options?: StyleImageMetadata): this;
  /** Gives an image other pixels, but no other size. */
  updateImage(name: string, image: ImageLike): this;
  removeImage(name: string): this;
  hasImage(name: string): boolean;
  listImages(): string[];
  getImage(name: string): { data: { width: number; height: number; data: Uint8ClampedArray }; pixelRatio: number; sdf: boolean } | undefined;
  /** Downloads a picture for `addImage`. */
  loadImage(url: string): Promise<{ data: ImageBitmap }>;
  loadImage(url: string, done: (error: Error | null, picture?: ImageBitmap) => void): void;

  /** The features that are drawn at a point, in the box between two points, or on the whole map. What is on top comes first. */
  queryRenderedFeatures(place?: PointLike | [PointLike, PointLike], options?: QueryRenderedFeaturesOptions): GeoJSONFeature[];
  queryRenderedFeatures(options: QueryRenderedFeaturesOptions): GeoJSONFeature[];
  /** All features of a source in the tiles that the map has now, also those that no layer draws. */
  querySourceFeatures(source: string, options?: { sourceLayer?: string; filter?: FilterSpecification }): GeoJSONFeature[];
}

export {};
