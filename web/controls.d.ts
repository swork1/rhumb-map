// What a page puts on a map: markers, popups and controls.

import { Evented } from "./events.js";
import type { CameraForBoundsOptions, FitBoundsOptions, Map } from "./map.js";
import type { LngLat, LngLatLike, Point, PointLike } from "./places.js";

export type Anchor = "center" | "top" | "bottom" | "left" | "right" | "top-left" | "top-right" | "bottom-left" | "bottom-right";
export type ControlPosition = "top-left" | "top-right" | "bottom-left" | "bottom-right";

/** Anything with these can be a control. */
export interface IControl {
  /** Makes the element that the map shows. */
  onAdd(map: Map): HTMLElement;
  onRemove(map: Map): void;
  getDefaultPosition?(): ControlPosition;
}

type Told<Name, Target> = { type: Name; target: Target };

/** A number of pixels away from the place, a point, or a point for each anchor. */
export type Offset = number | PointLike | { [anchor in Anchor]?: PointLike };
export interface PopupOptions {
  closeButton?: boolean; closeOnClick?: boolean; closeOnMove?: boolean; focusAfterOpen?: boolean;
  anchor?: Anchor; offset?: Offset; className?: string; maxWidth?: string;
  subpixelPositioning?: boolean; locationOccludedOpacity?: number | string;
}
export interface PopupEvents { open: Told<"open", Popup>; close: Told<"close", Popup> }

/** A box with text of the page, that points at a place on the map. */
export class Popup extends Evented<PopupEvents> {
  constructor(options?: PopupOptions);
  addTo(map: Map): this;
  remove(): this;
  isOpen(): boolean;
  getElement(): HTMLElement;
  getLngLat(): LngLat | undefined;
  setLngLat(place: LngLatLike): this;
  /** Lets it follow the mouse, until `setLngLat`. */
  trackPointer(): this;
  setText(text: string): this;
  /** The page has to trust this text: scripts in it can run. */
  setHTML(html: string): this;
  setDOMContent(node: Node): this;
  getMaxWidth(): string;
  setMaxWidth(width: string): this;
  getOffset(): Offset | undefined;
  setOffset(offset?: Offset): this;
  setSubpixelPositioning(on?: boolean): this;
  addClassName(name: string): this;
  removeClassName(name: string): this;
  /** Returns whether it has the name now. */
  toggleClassName(name: string): boolean;
}

type Alignment = "map" | "viewport" | "auto";
export interface MarkerOptions {
  /** Without one, the marker is a pin with this color and scale. */
  element?: HTMLElement; color?: string; scale?: number;
  anchor?: Anchor; offset?: PointLike; className?: string;
  draggable?: boolean; clickTolerance?: number; rotation?: number; rotationAlignment?: Alignment; pitchAlignment?: Alignment; subpixelPositioning?: boolean;
  opacity?: number | string; occludedOpacity?: number | string; opacityWhenCovered?: number | string;
}
export interface MarkerEvents { dragstart: Told<"dragstart", Marker>; drag: Told<"drag", Marker>; dragend: Told<"dragend", Marker> }

/** A pin, or an element of the page, that stays at a place on the map. */
export class Marker extends Evented<MarkerEvents> {
  constructor(options?: MarkerOptions);
  constructor(element: HTMLElement, options?: MarkerOptions);
  addTo(map: Map): this;
  remove(): this;
  getElement(): HTMLElement;
  getLngLat(): LngLat;
  setLngLat(place: LngLatLike): this;
  /** What is not given stays as it is. Without arguments both go back to their defaults. */
  setOpacity(opacity?: number | string, opacityWhenCovered?: number | string): this;
  /** A click on the marker opens and closes this popup. Without one, it has none any more. */
  setPopup(popup?: Popup | null): this;
  getPopup(): Popup | null | undefined;
  togglePopup(): this;
  getOffset(): Point;
  setOffset(offset: PointLike): this;
  isDraggable(): boolean;
  setDraggable(on?: boolean): this;
  getRotation(): number;
  /** In degrees, clockwise. */
  setRotation(degrees?: number): this;
  getRotationAlignment(): Alignment;
  setRotationAlignment(alignment?: Alignment): this;
  getPitchAlignment(): Alignment;
  setPitchAlignment(alignment?: Alignment): this;
  setSubpixelPositioning(on?: boolean): this;
  addClassName(name: string): this;
  removeClassName(name: string): this;
  toggleClassName(name: string): boolean;
}

/** `compact` says whether it can close, whatever the width of the map. The page has to trust `customAttribution`: it is HTML. */
export interface AttributionControlOptions { compact?: boolean; customAttribution?: string | string[] }
/** Says whom the map comes from. */
export class AttributionControl implements IControl {
  constructor(options?: AttributionControlOptions);
  onAdd(map: Map): HTMLElement;
  onRemove(map: Map): void;
  getDefaultPosition(): ControlPosition;
}

export interface FullscreenControlOptions { container?: HTMLElement | null; pseudo?: boolean }
export interface FullscreenControlEvents {
  fullscreenstart: Told<"fullscreenstart", FullscreenControl>;
  fullscreenend: Told<"fullscreenend", FullscreenControl>;
}
export class FullscreenControl extends Evented<FullscreenControlEvents> implements IControl {
  constructor(options?: FullscreenControlOptions);
  onAdd(map: Map): HTMLElement;
  onRemove(): void;
}

export interface NavigationControlOptions { showZoom?: boolean; showCompass?: boolean; visualizePitch?: boolean; visualizeRoll?: boolean }
/** Buttons to zoom, and one that puts north on top. */
export class NavigationControl implements IControl {
  constructor(options?: NavigationControlOptions);
  onAdd(map: Map): HTMLElement;
  onRemove(): void;
}

export interface TerrainControlOptions { source: string; exaggeration?: number }
/** A button that turns 3D ground on and off. */
export class TerrainControl implements IControl {
  constructor(options: TerrainControlOptions);
  onAdd(map: Map): HTMLElement;
  onRemove(): void;
}

export interface LogoControlOptions { compact?: boolean }
/** A control that shows a logo; this map shows none, so it is empty and hidden. */
export class LogoControl implements IControl {
  constructor(options?: LogoControlOptions);
  getDefaultPosition(): ControlPosition;
  onAdd(map: Map): HTMLElement;
  onRemove(): void;
}

type Unit = "metric" | "imperial" | "nautical";
/** `maxWidth` is in pixels. */
export interface ScaleControlOptions { maxWidth?: number; unit?: Unit }
export class ScaleControl implements IControl {
  constructor(options?: ScaleControlOptions);
  onAdd(map: Map): HTMLElement;
  onRemove(map: Map): void;
  getDefaultPosition(): ControlPosition;
  setUnit(unit: Unit): void;
}

export interface GeolocateControlOptions {
  positionOptions?: PositionOptions; fitBoundsOptions?: FitBoundsOptions & CameraForBoundsOptions;
  /** Keeps following the person, until they press the button again. */
  trackUserLocation?: boolean;
  followUserLocation?: boolean; showUserLocation?: boolean; showAccuracyCircle?: boolean; showUserHeading?: boolean; showButton?: boolean;
  geolocation?: Geolocation;
}
export interface GeolocateControlEvents {
  ready: Told<"ready", GeolocateControl>;
  geolocate: Told<"geolocate", GeolocateControl> & { coords: GeolocationCoordinates; timestamp: number };
  error: Told<"error", GeolocateControl> & { code: number; message: string };
  trackuserlocationstart: Told<"trackuserlocationstart", GeolocateControl>;
  trackuserlocationend: Told<"trackuserlocationend", GeolocateControl>;
}
/** A button that shows where the person is. */
export class GeolocateControl extends Evented<GeolocateControlEvents> implements IControl {
  constructor(options?: GeolocateControlOptions);
  onAdd(map: Map): HTMLElement;
  onRemove(map: Map): void;
  /** The same as a press on the button. Returns whether it could do something. */
  trigger(): boolean;
  setFollowUserLocation(follow?: boolean): this;
  setShowUserLocation(show?: boolean): this;
  setShowAccuracyCircle(show?: boolean): this;
  setShowUserHeading(show?: boolean): this;
  setFitBoundsOptions(options?: FitBoundsOptions & CameraForBoundsOptions): this;
}

export {}; // Without this, all names in here could be imported.
