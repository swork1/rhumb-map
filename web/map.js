// The `Map` that a page makes. It passes what the page asks to the WebAssembly, and what comes of it back to the page.

import { AttributionControl } from "./attribution_control.js";
import { BoxZoom } from "./box_zoom.js";
import { Canvas } from "./canvas.js";
import { Controls } from "./controls.js";
import { CooperativeGestures } from "./cooperative_gestures.js";
import { CustomLayers } from "./custom_layers.js";
import { DataEvents } from "./data_events.js";
import { deliver } from "./deliveries.js";
import { Downloads } from "./downloads.js";
import { element } from "./element.js";
import { Engine } from "./engine.js";
import { geojsonSource } from "./geojson_source.js";
import { Hash } from "./hash.js";
import { ImageCalls } from "./image_calls.js";
import { Input } from "./input.js";
import { LayerListeners } from "./layer_listeners.js";
import { LngLat } from "./lng_lat.js";
import { drawLetter } from "./letters.js";
import { Keyboard } from "./keyboard.js";
import { warn } from "./moves.js";
import { sizeOf } from "./pictures.js";
import { Placed, withoutElements } from "./placed.js";
import { pointOf } from "./point.js";
import { listenToPointing } from "./pointing.js";
import { makeSwitches } from "./switches.js";
import { Uploads } from "./uploads.js";
import { version } from "./version.js";

const OPTIONS = ["container", "style", "center", "zoom", "bearing", "bearingSnap", "pitch", "roll", "elevation", "centerClampedToGround", "terrainSkirtLength", "minPitch", "maxPitch", "maxBounds", "renderWorldCopies", "antialias", "pixelRatio", "preserveDrawingBuffer", "trackResize",
  "interactive", "minZoom", "maxZoom", "clickTolerance", "dragPan", "scrollZoom", "doubleClickZoom", "dragRotate", "rollEnabled", "keyboard", "boxZoom", "touchZoomRotate", "touchPitch", "pitchWithRotate",
  "attributionControl", "customAttribution", "bounds", "fitBoundsOptions",
  "localFontFamily", "localIdeographFontFamily", "crossSourceCollisions", "fadeDuration", "transformRequest", "zoomSnap", "zoomSnapOffset", "rotateSpeed", "pitchSpeed", "aroundCenter", "reduceMotion", "maxCanvasSize", "canvasContextAttributes", "transformConstrain", "transformCameraUpdate",
  "cooperativeGestures", "locale", "hash", "pitchRotateKey", "respectPrefersReducedMotion", "globalState", "projection", "failIfMajorPerformanceCaveat", "validateStyle", "maxTileCacheSize", "maxTileCacheZoomLevels", "cancelPendingTileRequestsWhileZooming", "zoomLevelsToOverscale",
  "refreshExpiredTiles", "anisotropicFilterPitch", "accessToken", "maplibreLogo", "logoPosition", "collectResourceTiming", "performanceMetricsCollection", "testMode"]; // No key, no logo, and no timing/metrics/test mode here.

const tileOf = ({ z, x, y }) => ({ tileID: { canonical: { z, x, y } } });

export class Map extends ImageCalls {
  #engine;
  #data;
  #canvas;
  #container;
  #holder;
  #room; // the size of the map, in pixels of the page
  #turn; // the last call of setStyle
  #downloads;
  #fonts = new Set(); // The loaded FontFace of this map, in document.fonts
  #placed;
  #uploads;
  #frame = 0; // the next drawing that the browser will do
  #styled = false;
  #complete = false; // the last drawing had everything
  #loaded = false;
  #moving = false; #zooming = false; #rotating = false;
  #words;
  #fades;
  #expiry;
  #expired = false;
  #repaints = false;
  #anisotropic;
  #helps = { showPadding: false, showCollisionBoxes: false, showTileBoundaries: false, showOverdrawInspector: false };
  #globalState; // what the page gives to each style
  #added; // what the page adds to the events of this movement
  #input;
  #pointing = new AbortController();
  #controls;
  #layerListeners = new LayerListeners(this);
  #asked = false; // the page asks for features
  #leaving = false; // the page hears that the map goes
  #removed = false;

  constructor(options) {
    const engine = new Engine();
    super(engine, {
      transformRequest: options.transformRequest, imageChanged: () => this.#data.styleChanged("image"),
      size: () => this.#size(), changed: (events, data) => this.#tell(events, data), isRemoved: () => this.#removed,
      snap: options.bearingSnap ?? 7, maxBounds: options.maxBounds, copies: options.renderWorldCopies, calms: options.respectPrefersReducedMotion, zoomSnap: options.zoomSnap, zoomSnapOffset: options.zoomSnapOffset, rotateSpeed: options.rotateSpeed, pitchSpeed: options.pitchSpeed, reduceMotion: options.reduceMotion,
      transformConstrain: options.transformConstrain, transformCameraUpdate: options.transformCameraUpdate, change: (...call) => this.#change(...call),
    });
    this.#engine = engine;
    this.setAnisotropicFilterPitch(options.anisotropicFilterPitch);
    this.#data = new DataEvents(this, engine, () => this.#removed);
    for (const [name, value] of Object.entries(options)) {
      if (!OPTIONS.includes(name) && value !== undefined) warn(`the option "${name}"`);
    }
    if (options.validateStyle === false) warn("validateStyle: false");
    const { container, style, center, zoom, bearing, pitch, roll, elevation = 0, centerClampedToGround = true, terrainSkirtLength = "auto", pixelRatio, antialias = false, preserveDrawingBuffer = false, failIfMajorPerformanceCaveat = false, trackResize = true, maxCanvasSize, canvasContextAttributes,
      interactive = true, minZoom, maxZoom, minPitch, maxPitch, clickTolerance = 3, keyboard = true, boxZoom = true, attributionControl = true, customAttribution, bounds, fitBoundsOptions,
      localFontFamily, localIdeographFontFamily = "sans-serif", crossSourceCollisions = true, fadeDuration = 300, transformRequest, globalState, projection, cooperativeGestures = false, locale, hash = false, rollEnabled = false } = options;
    if (projection && ((typeof projection === "string" ? projection : projection.type ?? projection.name) ?? "mercator") !== "mercator") warn("projection");
    this.#globalState = globalState;
    this.#words = { ...engine.words(), ...locale };
    this.#downloads = new Downloads(transformRequest, engine, options.refreshExpiredTiles !== false);
    this.#container = typeof container === "string" ? document.getElementById(container) : container;
    if (!(this.#container instanceof HTMLElement)) throw new Error(`there is no container "${container}" on the page`);
    const start = center && LngLat.convert(center);
    this.#engine.limitZoom(minZoom, maxZoom);
    this.#engine.limitPitch(minPitch, maxPitch);
    this.#engine.setCenterClamped(centerClampedToGround);
    this.#engine.setSkirts(terrainSkirtLength !== "none");
    this.#engine.chooseFonts(localFontFamily || "", localIdeographFontFamily || "");
    this.#engine.keepApart(!crossSourceCollisions);
    this.setFadeDuration(fadeDuration);
    this.#engine.jump(start, zoom, bearing, pitch, roll, elevation);
    this.#container.classList.add("mapboxgl-map");
    if (getComputedStyle(this.#container).position === "static") this.#container.style.position = "relative";
    this.#holder = element("div", "mapboxgl-canvas-container", this.#container);
    this.#canvas = new Canvas(this.#holder, { antialias, pixelRatio, preserveDrawingBuffer, failIfMajorPerformanceCaveat, maxCanvasSize, canvasContextAttributes, title: this.#words["Map.Title"] });
    this.#canvas.custom = new CustomLayers(this, this.#canvas.gl, () => this.#engine.customCamera(this.#size()));
    this.#placed = new Placed(this.#engine, (...call) => this.#change(...call), (...given) => this.#addRaster(...given), () => this.triggerRepaint());
    this.#uploads = new Uploads(this.#canvas, (...given) => this.#engine.giveJob(...given));
    this.#canvas.element.addEventListener("webglcontextlost", (originalEvent) => {
      originalEvent.preventDefault();
      if (this.#removed) return;
      cancelAnimationFrame(this.#frame);
      this.#frame = 0;
      this.fire("webglcontextlost", { originalEvent });
    });
    this.#canvas.element.addEventListener("webglcontextrestored", (originalEvent) => {
      if (this.#removed) return;
      this.#canvas.restore();
      this.#engine.renewShapes();
      this.#uploads.forget();
      this.#fit();
      this.triggerRepaint();
      this.fire("webglcontextrestored", { originalEvent });
    });
    this.#fit();
    const address = hash ? new Hash(this.#engine, hash === true ? "" : hash) : undefined;
    address?.follow(this, this.#pointing.signal);
    const there = address?.read();
    if (there) this.jumpTo(there);
    else if (bounds) this.jumpTo(this.cameraForBounds(bounds, { bearing, ...fitBoundsOptions, pitch: fitBoundsOptions?.pitch ?? pitch }) ?? {});
    if (trackResize) this.#canvas.follow(this.#container, () => this.resize());
    listenToPointing(this, this.#holder, { tolerance: clickTolerance, signal: this.#pointing.signal, prevented: (event) => {
      if (this.#removed) return;
      // The wheel did nothing yet: its listener in `input.js` comes after this.
      if (event.type === "wheel") event.stopImmediatePropagation();
      else if (["mousedown", "touchstart", "dblclick"].includes(event.type)) this.#input?.letGo();
    } });
    Object.assign(this, makeSwitches(this.#engine, options));
    this.keyboard = new Keyboard(interactive && keyboard, this, this.#canvas.element, this.#pointing.signal);
    this.boxZoom = new BoxZoom(interactive && boxZoom, this, this.#holder, clickTolerance, this.#pointing.signal);
    if (interactive) {
      this.#input = new Input(this.#holder, {
        finger: (...given) => this.#engine.finger(...given, this.#size()),
        wheel: (x, y, turn, unit, fine) => {
          const { rates: [fingers, wheel], isInMiddle } = this.scrollZoom;
          const middle = this.project(this.getCenter());
          this.#engine.wheel(...(isInMiddle ? [middle.x, middle.y] : [x, y]), turn * (fine ? fingers : wheel), unit, fine);
        },
        after: () => this.triggerRepaint(),
        turns: () => this.dragRotate.isEnabled(),
        rolls: () => rollEnabled && this.dragRotate.isEnabled(),
        turnKey: options.pitchRotateKey,
        wheels: (event) => this.scrollZoom.isEnabled() && this.cooperativeGestures.letsWheel(event),
        isGentle: () => this.cooperativeGestures.isNeeded(),
        takes: (event) => this.boxZoom.begin(event),
      });
      this.cooperativeGestures = new CooperativeGestures(cooperativeGestures, this, this.#holder, this.#pointing.signal);
      this.on("dragstart", () => this.#input.showDrag(true));
      this.on("dragend", () => this.#input.showDrag(false));
    }
    this.#controls = new Controls(this, this.#container);
    if (attributionControl) this.addControl(new AttributionControl({ customAttribution, ...attributionControl }));
    if (style) this.setStyle(style);
  }

  addInteraction(id, options) {
    if (this.#layerListeners.addInteraction(id, options)) this.#ask();
    return this;
  }
  removeInteraction(id) { this.#layerListeners.removeInteraction(id); return this; }

  /** Between them can be the id of a layer, or a list of those: then the listener only hears of what happens on their features. */
  on(type, ...rest) { return rest.length < 2 ? super.on(type, ...rest) : this.#layerOn(type, rest); }
  once(type, ...rest) { return rest.length < 2 ? super.once(type, ...rest) : this.#layerOn(type, rest, true); }
  #layerOn(type, [layers, listener], once) {
    this.#layerListeners.on(type, layers, listener, once);
    this.#ask();
    return this;
  }

  off(type, ...rest) {
    if (rest.length < 2) return super.off(type, ...rest);
    this.#layerListeners.off(type, ...rest);
    return this;
  }

  getCanvas() { return this.#canvas.element; }
  getCanvasContainer() { return this.#holder; }
  getContainer() { return this.#container; }
  getPixelRatio() { return this.#canvas.ratio; }
  setPixelRatio(ratio) {
    if (this.#removed) return this;
    this.#canvas.setRatio(ratio);
    return this.#refit();
  }
  redraw() { if (!this.#removed) this.#draw(); return this; }
  setTransformRequest(fn) { this.#downloads.setTransform(fn); this._loads.setTransform(fn); return this; }
  getLayer(id) { return this.#canvas?.custom.get(id) ?? super.getLayer(id); }
  /** What the map calls something, by the names in `words_json` in `pkg/view/view.blood`. Controls of a page use this too. */
  _getUIString(name) { return this.#words[name] ?? name; }
  _scaleBar(meters, width, unit) { return this.#engine.scaleBar(meters, width, unit); }
  getCooperativeGestures() { return this.cooperativeGestures?.isEnabled() ?? false; }
  setCooperativeGestures(on) { this.cooperativeGestures?.[on ? "enable" : "disable"](); return this; }
  get version() { return version; }
  /** Whether the map draws again and again, also when nothing changes. */
  get repaint() { return this.#repaints; }
  set repaint(on) { this.#repaints = Boolean(on); this.triggerRepaint(); }
  /** Lines that help to make a page: where the padding ends, how much room icons and words take, and where the tiles are. */
  get showPadding() { return this.#helps.showPadding; }
  set showPadding(on) { this.#help("showPadding", on); }
  get showCollisionBoxes() { return this.#helps.showCollisionBoxes; }
  set showCollisionBoxes(on) { this.#help("showCollisionBoxes", on); }
  get showTileBoundaries() { return this.#helps.showTileBoundaries; }
  set showTileBoundaries(on) { this.#help("showTileBoundaries", on); }
  /** Colors each pixel by how often it was drawn: black none, white eight or more. */
  get showOverdrawInspector() { return this.#helps.showOverdrawInspector; }
  set showOverdrawInspector(on) { this.#help("showOverdrawInspector", on); }
  /** The pitch above which photos are filtered sharply, in degrees. */
  getAnisotropicFilterPitch() { return this.#anisotropic; }
  setAnisotropicFilterPitch(pitch) {
    this.#engine.setAnisotropic(pitch ?? 20);
    this.#anisotropic = pitch ?? 20;
    this.triggerRepaint();
    return this;
  }

  #help(name, on) {
    this.#helps[name] = Boolean(on);
    this.#engine.showHelps(...Object.values(this.#helps));
    this.triggerRepaint();
  }
  /** How long words and icons take to come or go, in milliseconds. */
  getFadeDuration() { return this.#fades; }
  setFadeDuration(duration) { this.#fades = duration; this.#engine.fade(duration); return this; }
  isMoving() { return this.#moving; }
  isZooming() { return this.#zooming; }
  isRotating() { return this.#rotating; }

  /** Puts a control in a corner of the map, such as "top-right". */
  addControl(control, corner) { this.#controls.add(control, corner); return this; }
  removeControl(control) { this.#controls.remove(control); return this; }
  hasControl(control) { return this.#controls.has(control); }

  /** The credits that the style and its map files want to be shown, as HTML that nobody checked. */
  getCredits() { return this.#engine.written("credits") ?? []; }

  isStyleLoaded() { return this.#styled; }
  /** Whether all of a source that can be seen is here, or cannot be had. */
  isSourceLoaded(id) {
    if (this.#engine.written("source", id)) return this.#data.isSourceLoaded(id);
    this.fire("error", { error: new Error(`isSourceLoaded: there is no source "${id}"`) });
  }
  areTilesLoaded() { return this.#styled && this.#data.areTilesLoaded(); }
  loaded() { return this.#styled && this.#complete && this.#frame === 0; }
  /** Whether nothing moves, comes or changes any more. */
  idle() { return this.loaded() && !this.#moving; }

  /** Takes a style, or the address of one, and the values for `["global-state", name]`. Without those, it gets the ones of the option. */
  setStyle(style, { globalState = this.#globalState } = {}) {
    if (this.#removed) return this;
    clearTimeout(this.#expiry);
    this.#downloads.stop();
    this.#forgetFonts();
    this.#styled = false;
    this.#engine.image("leave");
    this.#data.styleLoads();
    this.#readStyle(style, globalState, this.#turn = {});
    return this;
  }

  async #readStyle(style, globalState, turn) {
    try {
      // The page can still add listeners after `new Map(...)`, also when the style is there already.
      const json = await (typeof style === "string" ? this.#downloads.text(style) : JSON.stringify(style, withoutElements));
      if (turn !== this.#turn) return;
      const { error, unsupported } = this.#engine.setStyle(json, typeof style === "string" ? style : "", globalState);
      if (error) throw new Error(`cannot use this style: ${error}`);
      this.#canvas.forgetShapes();
      this.#canvas.custom.clear();
      this.#uploads.forget();
      this.#placed.startOver(style.sources);
      unsupported.forEach(warn);
    } catch (error) {
      if (turn === this.#turn) this.fire("error", { error });
      return;
    }
    this.#styled = true;
    this.triggerRepaint();
    this.#data.styleCame();
    if (turn === this.#turn) this.fire("style.load");
  }

  /** What a source is, or `undefined`. GeoJSON can be changed with its `setData`. */
  getSource(id) {
    const source = this.#engine.written("source", id);
    if (["image", "canvas", "video"].includes(source?.type)) return this.#placed.source(id, source);
    if (source?.type !== "geojson") return source && { id, ...source };
    const ask = (question) => (this.#removed ? "the map is removed" : this.#engine.querySource(question, this.#size()));
    return geojsonSource(id, source, (...call) => this.#change(...call), ask, () => this.#engine.written("source", id)?.data);
  }

  /** How high the ground is at a place, in meters: as it is drawn, or as it is. `null` when that is not known yet, or the ground is flat. */
  queryTerrainElevation(place, { exaggerated = true } = {}) {
    const height = this.#removed ? NaN : this.#engine.height(LngLat.convert(place), exaggerated);
    return Number.isNaN(height) ? null : height;
  }

  addSource(id, source) { this.#placed.take(id, source); return this.#change("addSource", id, source); }
  removeSource(id) {
    this.#change("removeSource", id);
    if (!this.#engine.written("source", id)) this.#placed.forget(id);
    return this;
  }

  /** A change that is not possible is told in an `error` event, and leaves the style as it was. */
  #change(...call) {
    if (this.#removed) return this;
    if (!this.#styled) throw new Error(`${call[0]}: the style is not loaded yet`);
    const custom = call[0] === "addLayer" && call[1]?.type === "custom";
    const sent = custom ? [call[0], JSON.parse(JSON.stringify(call[1], ["id", "type", "renderingMode", "minzoom", "maxzoom"])), call[2]] : call;
    const { error, unsupported } = this.#engine.change(...sent);
    unsupported.forEach(warn);
    if (!error && custom) this.#canvas.custom.add(call[1]);
    if (!error && call[0] === "removeLayer") this.#canvas.custom.remove(call[1]);
    this.triggerRepaint();
    if (error) this.fire("error", { error: new Error(`${call[0]}: ${error}`) });
    else this.#data.styleChanged(...call);
    return this;
  }

  /**
   * The features that are drawn at a point, in the box between two points, or on the whole map. What is on top comes first.
   * `layers` are the ids of the only layers to look in, and `filter` is one more filter.
   */
  queryRenderedFeatures(place, options) {
    // The options can also be the only thing given.
    if (options === undefined && place && !Array.isArray(place) && place.x === undefined) [place, options] = [undefined, place];
    if (this.#removed || !this.#styled) return [];
    const points = !place ? undefined : Array.isArray(place) && typeof place[0] !== "number" ? place : [place, place];
    const { layers, filter } = options ?? {};
    return this.#found("queryRenderedFeatures", this.#engine.query({ box: points?.flatMap(pointOf), layers, filter }, this.#size()));
  }

  /**
   * All features of a source in the tiles that the map has now for the screen, also those that no layer draws. A feature in several tiles
   * is there more than once, and may be cut at their edges. Map files and vector tiles need the name of a `sourceLayer`. `filter` can choose some.
   */
  querySourceFeatures(source, { sourceLayer, filter } = {}) {
    if (this.#removed || !this.#styled) return [];
    return this.#found("querySourceFeatures", this.#engine.querySource({ source, sourceLayer, filter }, this.#size()));
  }

  #found(call, found) {
    this.#ask();
    if (typeof found !== "string") return found;
    this.fire("error", { error: new Error(`${call}: ${found}`) });
    return [];
  }

  /** The first question makes the map get more of its map files, for the next ones. So ask one early, about nothing. */
  #ask() {
    if (this.#asked || this.#removed) return;
    this.#asked = true;
    this.#engine.query({ layers: [] }, this.#size());
    this.triggerRepaint();
  }

  resize() { return this.#removed ? this : this.#refit().fire("resize"); }
  #refit() {
    this.#fit();
    // Changing the canvas size clears it, so draw before the browser shows it.
    this.#draw();
    return this;
  }

  triggerRepaint() {
    if (!this.#removed) this.#frame ||= requestAnimationFrame((time) => this.#draw(time));
  }

  remove() {
    if (this.#removed || this.#leaving) return;
    this.#leaving = true;
    // The page may ask the map something for the last time, also when its popups close.
    this.fire("remove");
    this.#removed = true;
    this.#placed.startOver();
    this.#downloads.stop();
    this.#forgetFonts();
    this._loads.stop();
    this.#turn = undefined;
    this.#pointing.abort();
    this.#layerListeners.stop();
    this.#controls.stop();
    this.#input?.stop();
    clearTimeout(this.#expiry);
    cancelAnimationFrame(this.#frame);
    this.#canvas.custom.clear();
    this.#canvas.remove();
    this.#engine.remove(this.#size());
    this.#holder.remove();
    this.#container.classList.remove("mapboxgl-map");
  }

  /** Downloads something, and draws again with it. */
  async #bring(order) {
    const tile = order.tile ? tileOf(order) : undefined;
    if (order.source) this.#data.orders(order.source, tile);
    const came = await deliver(order, {
      engine: this.#engine, downloads: this.#downloads, placed: this.#placed, pictures: this._pictures, fonts: this.#fonts,
      addRaster: (...given) => this.#addRaster(...given), isRemoved: () => this.#removed,
    });
    if (!came) return;
    if (order.tile) this.#setExpiry();
    this.triggerRepaint();
    if (order.source) this.#data.came(order.source, tile);
  }

  #forgetFonts() {
    for (const face of this.#fonts) document.fonts.delete(face);
    this.#fonts.clear();
  }

  /** One timer for the next tile of the map that expires, set when tiles come or go and after the frame that it asks for. */
  #setExpiry() {
    clearTimeout(this.#expiry);
    this.#expired = false;
    const at = this.#engine.nextExpiry();
    const delay = Math.max(0, at - performance.now());
    // A browser runs a longer timer at once.
    if (at > 0 && delay < 2 ** 31) this.#expiry = setTimeout(() => { this.#expired = true; this.triggerRepaint(); }, delay);
  }

  /** Gives the map a tile, or a picture that lies on it. */
  #addRaster(number, image, expires) {
    const size = sizeOf(image);
    this.#canvas.addRaster(number, image);
    this.#engine.givePicture(number, size, expires);
  }

  async #work({ number, job }) {
    const done = await this.#engine.work(job);
    if (this.#removed) return;
    if (done) this.#uploads.add(number, done);
    this.triggerRepaint();
  }

  /** Of the map, in pixels of the page. */
  #size() { return this.#room; }

  #fit() {
    // Asking the browser takes long after the page changed, so only do that when the size may be another.
    const { clientWidth: width, clientHeight: height } = this.#container;
    this.#room = { width, height };
    this.#canvas.resize(width, height);
  }

  #tell(events, data) {
    if (data) this.#added = data;
    for (const type of events) {
      if (this.#removed) return;
      const added = this.#added;
      if (type === "dragstart" || type === "moveend") this.#added = undefined;
      if (type === "movestart") this.#moving = true;
      if (type === "moveend") this.#moving = false;
      if (type === "zoomstart") this.#zooming = true;
      if (type === "zoomend") this.#zooming = false;
      if (type === "rotatestart") this.#rotating = true;
      if (type === "rotateend") this.#rotating = false;
      this.fire(type, { ...added });
    }
  }

  #draw(time = performance.now()) {
    cancelAnimationFrame(this.#frame);
    this.#frame = 0;
    const size = this.#size();
    this.#tell(this._turned(this.#engine.goOn(time, size), size));
    if (this.#removed) return;
    if (this.listens("renderstart")) { this.fire("renderstart"); if (this.#removed) return; }
    if (this.#placed.follow() || this.#moving) this.triggerRepaint();
    // A map that moves has to keep up with the screen, and shows larger or smaller tiles for a moment.
    if (this.#uploads.send((this.#moving ? 2 : 8) * 1024 * 1024)) this.triggerRepaint();
    if (this.#engine.prepare(size, this.#moving ? 4 : 12)) this.triggerRepaint();
    const { calls, complete } = this.#engine.draw(size, this.#canvas.ratio);
    if (this.#engine.isFading() || this.#repaints) this.triggerRepaint();
    const { downloads, jobs, shapes, gone, gone_pictures, cancel, missing_images, unsupported, problems, warnings, tile_errors } = this.#engine.news();
    for (const number of cancel) this.#downloads.cancel(number);
    for (const shape of shapes) this.#canvas.addShape(shape);
    for (const number of gone) this.#canvas.dropShape(number);
    for (const number of gone_pictures) { for (const all of [this._pictures, this.#placed]) all.drop(number); this.#canvas.dropRaster(number); }
    // The time of a frame can be a little behind the timer. A tile that is not due yet gets another one.
    if (gone.length || gone_pictures.length || this.#expired) this.#setExpiry();
    this.#canvas.draw(calls, this._pictures);
    this.#complete = complete;
    for (const job of jobs) this.#work(job);
    for (const order of downloads) {
      if (order.kind === "FontFace" || !order.letter) this.#bring(order);
      else {
        this.#engine.giveLetter(order.number, drawLetter(order.letter, order.font));
        this.triggerRepaint();
      }
    }
    this.fire("render");
    for (const id of missing_images) {
      this.fire("styleimagemissing", { id });
      if (this.#removed) return;
      if (!this.listens("styleimagemissing") && !this.hasImage(id)) console.warn(`Rhumb Map: there is no image "${id}". The page can add it with addImage.`);
    }
    for (const what of unsupported) warn(what);
    for (const what of warnings) console.warn(`Rhumb Map: ${what}`);
    for (const [i, problem] of problems.entries()) {
      const about = tile_errors.find((entry) => entry.at === i);
      this.fire("error", { error: new Error(problem), ...(about && { sourceId: about.source, ...(about.tile && { tile: tileOf(about) }) }) });
    }
    this.#data.drawn();
    if (!this.#styled || !this.#complete || this.#removed) return;
    if (!this.#loaded) {
      this.#loaded = true;
      this.fire("load");
    }
    if (this.#frame === 0) this.fire("idle");
  }
}
