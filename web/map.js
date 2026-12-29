// The `Map` that a page makes. It passes what the page asks to the WebAssembly, and what comes of it back to the page.

import { AttributionControl } from "./attribution_control.js";
import { BoxZoom } from "./box_zoom.js";
import { Canvas } from "./canvas.js";
import { Controls } from "./controls.js";
import { CooperativeGestures } from "./cooperative_gestures.js";
import { DataEvents } from "./data_events.js";
import { deliver } from "./deliveries.js";
import { Downloads } from "./downloads.js";
import { Engine } from "./engine.js";
import { geojsonSource } from "./geojson_source.js";
import { Input } from "./input.js";
import { LayerListeners } from "./layer_listeners.js";
import { LngLat } from "./lng_lat.js";
import { drawLetter } from "./letters.js";
import { Keyboard } from "./keyboard.js";
import { Moves, warn } from "./moves.js";
import { loadPicture, Pictures, pixelsOf, sizeOf } from "./pictures.js";
import { Placed, withoutElements } from "./placed.js";
import { pointOf } from "./point.js";
import { listenToPointing } from "./pointing.js";
import { makeSwitches } from "./switches.js";
import { Uploads } from "./uploads.js";
import { WORDS } from "./words.js";

const OPTIONS = ["container", "style", "center", "zoom", "bearing", "bearingSnap", "pitch", "minPitch", "maxPitch", "maxBounds", "renderWorldCopies", "antialias", "pixelRatio", "preserveDrawingBuffer", "trackResize",
  "interactive", "minZoom", "maxZoom", "clickTolerance", "dragPan", "scrollZoom", "doubleClickZoom", "dragRotate", "keyboard", "boxZoom", "touchZoomRotate", "touchPitch", "pitchWithRotate",
  "attributionControl", "customAttribution", "bounds", "fitBoundsOptions",
  "localFontFamily", "localIdeographFontFamily", "crossSourceCollisions", "fadeDuration", "transformRequest",
  "cooperativeGestures", "locale", "globalState", "accessToken"]; // Nothing here needs one, but pages may give it.

export class Map extends Moves {
  #engine;
  #data;
  #canvas;
  #container;
  #holder;
  #room; // the size of the map, in pixels of the page
  #turn; // the last call of setStyle
  #downloads;
  #pictures = new Pictures();
  #placed;
  #uploads;
  #loads; // of `loadImage`
  #frame = 0; // the next drawing that the browser will do
  #styled = false;
  #complete = false; // the last drawing had everything
  #loaded = false;
  #moving = false; #zooming = false; #rotating = false;
  #words;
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
    super(engine, { size: () => this.#size(), changed: (events, data) => this.#tell(events, data), isRemoved: () => this.#removed, snap: options.bearingSnap ?? 7,
      maxBounds: options.maxBounds, copies: options.renderWorldCopies });
    this.#engine = engine;
    this.#data = new DataEvents(this, engine, () => this.#removed);
    for (const [name, value] of Object.entries(options)) {
      if (!OPTIONS.includes(name) && value !== undefined) warn(`the option "${name}"`);
    }
    const { container, style, center, zoom, bearing, pitch, pixelRatio, antialias = false, preserveDrawingBuffer = false, trackResize = true,
      interactive = true, minZoom, maxZoom, minPitch, maxPitch, clickTolerance = 3, keyboard = true, boxZoom = true, attributionControl = true, customAttribution, bounds, fitBoundsOptions,
      localFontFamily, localIdeographFontFamily = "sans-serif", crossSourceCollisions = true, fadeDuration = 300, transformRequest, globalState, cooperativeGestures = false, locale } = options;
    this.#globalState = globalState;
    this.#words = { ...WORDS, ...locale };
    this.#downloads = new Downloads(transformRequest);
    this.#loads = new Downloads(transformRequest);
    this.#container = typeof container === "string" ? document.getElementById(container) : container;
    if (!(this.#container instanceof HTMLElement)) throw new Error(`there is no container "${container}" on the page`);
    const start = center && LngLat.convert(center);
    this.#engine.limitZoom(minZoom, maxZoom);
    this.#engine.limitPitch(minPitch, maxPitch);
    this.#engine.chooseFonts(localFontFamily || "", localIdeographFontFamily || "");
    this.#engine.keepApart(!crossSourceCollisions);
    this.#engine.fade(fadeDuration);
    this.#engine.jump(start, zoom, bearing, pitch);
    this.#container.classList.add("mapboxgl-map");
    if (getComputedStyle(this.#container).position === "static") this.#container.style.position = "relative";
    this.#holder = document.createElement("div");
    this.#holder.className = "mapboxgl-canvas-container";
    this.#container.append(this.#holder);
    this.#canvas = new Canvas(this.#holder, { antialias, pixelRatio, preserveDrawingBuffer, title: this.#words["Map.Title"] });
    this.#placed = new Placed(this.#engine, (...call) => this.#change(...call), (...given) => this.#addRaster(...given), () => this.triggerRepaint());
    this.#uploads = new Uploads(this.#canvas, (...given) => this.#engine.giveJob(...given));
    this.#canvas.element.addEventListener("webglcontextlost", (originalEvent) => {
      originalEvent.preventDefault();
      if (!this.#removed) this.fire("webglcontextlost", { originalEvent });
    });
    this.#canvas.element.addEventListener("webglcontextrestored", () => {
      this.#canvas.restore();
      this.#engine.renewShapes();
      this.#uploads.forget();
      this.triggerRepaint();
      this.fire("webglcontextrestored");
    });
    this.#fit();
    if (bounds) this.jumpTo(this.cameraForBounds(bounds, { bearing, ...fitBoundsOptions }) ?? {});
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
        wheel: (...given) => this.#engine.wheel(...given),
        after: () => this.triggerRepaint(),
        turns: () => this.dragRotate.isEnabled(),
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

  /** Between them can be the id of a layer, or a list of those: then the listener only hears of what happens on their features. */
  on(type, ...rest) {
    if (rest.length < 2) return super.on(type, ...rest);
    this.#layerListeners.on(type, ...rest);
    this.#ask();
    return this;
  }

  once(type, ...rest) {
    if (rest.length < 2) return super.once(type, ...rest);
    this.#layerListeners.on(type, ...rest, true);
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
  /** What the map calls something, by the names in `words.js`. Controls of a page use this too. */
  _getUIString(name) { return this.#words[name] ?? name; }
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

  /** Takes a style, or the address of one, and the values for `["global-state", name]`. Without those, it gets the ones of the option. */
  setStyle(style, { globalState = this.#globalState } = {}) {
    if (this.#removed) return this;
    this.#downloads.stop();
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

  getStyle() { return this.#engine.written("style"); }
  getLayer(id) { return this.#engine.written("layer", id); }
  getFilter(id) { return this.getLayer(id)?.filter; }
  getPaintProperty(id, name) { return this.getLayer(id)?.paint?.[name]; }
  getLayoutProperty(id, name) { return this.getLayer(id)?.layout?.[name]; }

  /** What a source is, or `undefined`. GeoJSON can be changed with its `setData`. */
  getSource(id) {
    const source = this.#engine.written("source", id);
    if (["image", "canvas", "video"].includes(source?.type)) return this.#placed.source(id, source);
    if (source?.type !== "geojson") return source && { id, ...source };
    const ask = (question) => (this.#removed ? "the map is removed" : this.#engine.querySource(question, this.#size()));
    return geojsonSource(id, source, (...call) => this.#change(...call), ask);
  }

  /** Where the heights of the ground come from: `{ source, exaggeration }`, or nothing for flat ground. */
  setTerrain(terrain) { return this.#change("setTerrain", terrain); }
  getTerrain() { return this.getStyle()?.terrain ?? null; }

  /** What is above the horizon of a tilted map, and its fog: `sky` of a style, or nothing. */
  setSky(sky) { return this.#change("setSky", sky); }
  getSky() { return this.getStyle()?.sky; }

  /** The light that falls on buildings: `light` of a style, or nothing for the usual one. */
  setLight(light) { return this.#change("setLight", light); }
  getLight() { return this.getStyle()?.light; }

  /** How high the ground is at a place, in meters: as it is drawn, or as it is. `null` when that is not known yet, or the ground is flat. */
  queryTerrainElevation(place, { exaggerated = true } = {}) {
    const height = this.#removed ? NaN : this.#engine.height(LngLat.convert(place), exaggerated);
    return Number.isNaN(height) ? null : height;
  }

  /** Values for all of the style, which its layers use with `["global-state", name]`. `null` is the default that the style has. */
  setGlobalStateProperty(name, value) { return this.#change("setGlobalStateProperty", name, value); }
  getGlobalState() { return this.#engine.written("state") ?? {}; }

  /** What the page says about one feature, which paint settings use with `["feature-state", name]`: `{ source, sourceLayer, id }`, and an object. */
  setFeatureState(feature, state) { return this.#change("setFeatureState", feature, state); }
  getFeatureState(feature) { return this.#engine.written("feature", JSON.stringify(feature)) ?? {}; }
  /** Forgets what is under this name, or all about the feature, or without an `id` about all of the layer. */
  removeFeatureState(feature, name) { return this.#change("removeFeatureState", feature, name); }

  addSource(id, source) { this.#placed.take(id, source); return this.#change("addSource", id, source); }
  removeSource(id) {
    this.#change("removeSource", id);
    if (!this.#engine.written("source", id)) this.#placed.forget(id);
    return this;
  }
  /** `before` is the id of the layer that comes on top of it. Without one, it goes on top of all. */
  addLayer(layer, before) { return this.#change("addLayer", layer, before); }
  moveLayer(id, before) { return this.#change("moveLayer", id, before); }
  removeLayer(id) { return this.#change("removeLayer", id); }
  setLayerZoomRange(id, least, most) { return this.#change("setLayerZoomRange", id, least, most); }
  setFilter(id, filter) { return this.#change("setFilter", id, filter); }
  setPaintProperty(id, name, value) { return this.#change("setPaintProperty", id, name, value); }
  setLayoutProperty(id, name, value) { return this.#change("setLayoutProperty", id, name, value); }

  /**
   * Adds an image for layers to use: an element, an `ImageBitmap`, an `ImageData`, or an object with a width, height and data. The
   * options are those of an image in the sheet of a style, such as `pixelRatio` and `sdf`. The images go when the map gets another style.
   */
  addImage(name, image, options) { return this.#putImage("add", name, image, options); }
  /** Gives an image other pixels, but no other size. */
  updateImage(name, image) { return this.#putImage("update", name, image); }
  removeImage(name) { return this.#tryImage(() => this.#engine.image("remove", name)); }
  hasImage(name) { return this.#engine.image("get", name) !== null; }
  /** The names of all images, also those of the style. */
  listImages() { return this.#engine.image("names"); }

  /** The pixels of an image and how it is used, or `undefined`. */
  getImage(name) {
    const found = this.#engine.image("get", name);
    return found ? { data: this.#pictures.part(found), pixelRatio: found.pixelRatio, sdf: found.sdf } : undefined;
  }

  /** Downloads a picture for `addImage`. It comes as `data` of what is promised, or in a call of `done(error, picture)`. */
  loadImage(url, done) {
    const coming = loadPicture(this.#loads, url);
    if (!done) return coming;
    coming.then(({ data }) => done(null, data), done);
  }

  #putImage(what, name, image, options) {
    return this.#tryImage(() => {
      const pixels = pixelsOf(image);
      const { width, height } = pixels;
      this.#pictures.add(this.#engine.image(what, name, { ...options, width, height }), pixels);
    });
  }

  #tryImage(use) {
    if (this.#removed) return this;
    try {
      use();
      this.#data.styleChanged("image");
    } catch (error) { this.fire("error", { error }); }
    this.triggerRepaint();
    return this;
  }

  /** A change that is not possible is told in an `error` event, and leaves the style as it was. */
  #change(...call) {
    if (this.#removed) return this;
    if (!this.#styled) throw new Error(`${call[0]}: the style is not loaded yet`);
    const { error, unsupported } = this.#engine.change(...call);
    unsupported.forEach(warn);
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

  resize() {
    if (this.#removed) return this;
    this.#fit();
    // Changing the size clears the canvas, so draw before the browser shows it.
    this.#draw();
    return this.fire("resize");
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
    this.#loads.stop();
    this.#turn = undefined;
    this.#pointing.abort();
    this.#layerListeners.stop();
    this.#controls.stop();
    this.#input?.stop();
    cancelAnimationFrame(this.#frame);
    this.#canvas.remove();
    this.#engine.remove(this.#size());
    this.#holder.remove();
    this.#container.classList.remove("mapboxgl-map");
  }

  /** Downloads something, and draws again with it. */
  async #bring(order) {
    if (order.source) this.#data.orders(order.source);
    const came = await deliver(order, {
      engine: this.#engine, downloads: this.#downloads, placed: this.#placed, pictures: this.#pictures,
      addRaster: (...given) => this.#addRaster(...given), isRemoved: () => this.#removed,
    });
    if (!came) return;
    this.triggerRepaint();
    if (order.source) this.#data.came(order.source);
  }

  /** Gives the map a tile, or a picture that lies on it. */
  #addRaster(number, image) {
    const size = sizeOf(image);
    this.#canvas.addRaster(number, image);
    this.#engine.givePicture(number, size);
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
    this.#tell(this.#engine.goOn(time, size));
    if (this.#removed) return;
    if (this.#placed.follow() || this.#moving) this.triggerRepaint();
    // A map that moves has to keep up with the screen, and shows larger or smaller tiles for a moment.
    if (this.#uploads.send((this.#moving ? 2 : 8) * 1024 * 1024)) this.triggerRepaint();
    if (this.#engine.prepare(size, this.#moving ? 4 : 12)) this.triggerRepaint();
    const { calls, complete } = this.#engine.draw(size, this.#canvas.ratio);
    if (this.#engine.isFading()) this.triggerRepaint();
    const { downloads, jobs, shapes, gone, gone_pictures, cancel, missing_images, unsupported, problems } = this.#engine.news();
    for (const number of cancel) this.#downloads.cancel(number);
    for (const shape of shapes) this.#canvas.addShape(shape);
    for (const number of gone) this.#canvas.dropShape(number);
    for (const number of gone_pictures) { for (const all of [this.#pictures, this.#placed]) all.drop(number); this.#canvas.dropRaster(number); }
    this.#canvas.draw(calls, this.#pictures);
    this.#complete = complete;
    for (const job of jobs) this.#work(job);
    for (const order of downloads) {
      if (!order.letter) this.#bring(order);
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
    for (const problem of problems) this.fire("error", { error: new Error(problem) });
    this.#data.drawn();
    if (!this.#styled || !this.#complete || this.#removed) return;
    if (!this.#loaded) {
      this.#loaded = true;
      this.fire("load");
    }
    if (this.#frame === 0) this.fire("idle");
  }
}
