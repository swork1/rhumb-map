// The `Map` that a page makes. It passes what the page asks to the WebAssembly, and what comes of it back to the page.

import { AttributionControl } from "./attribution_control.js";
import { Canvas } from "./canvas.js";
import { Controls } from "./controls.js";
import { Downloads } from "./downloads.js";
import { Engine } from "./engine.js";
import { Evented } from "./events.js";
import { Input } from "./input.js";
import { LayerListeners } from "./layer_listeners.js";
import { LngLat } from "./lng_lat.js";
import { LngLatBounds } from "./lng_lat_bounds.js";
import { drawLetter } from "./letters.js";
import { loadPicture, Pictures, pixelsOf, readPicture } from "./pictures.js";
import { pointOf } from "./point.js";
import { listenToPointing } from "./pointing.js";
import { Uploads } from "./uploads.js";
import { readFit, readTrip } from "./trip.js";

const OPTIONS = ["container", "style", "center", "zoom", "antialias", "pixelRatio", "preserveDrawingBuffer", "trackResize",
  "interactive", "minZoom", "maxZoom", "clickTolerance",
  "attributionControl", "customAttribution", "bounds", "fitBoundsOptions",
  "localFontFamily", "localIdeographFontFamily", "crossSourceCollisions", "fadeDuration"];

const warn = (what) => console.warn(`Rhumb Map: not supported yet: ${what}`);

export class Map extends Evented {
  #engine;
  #canvas;
  #container;
  #holder;
  #room; // the size of the map, in pixels of the page
  #sizes;
  #turn; // the last call of setStyle
  #downloads = new Downloads();
  #pictures = new Pictures();
  #uploads;
  #loads = new Downloads(); // of `loadImage`
  #frame = 0; // the next drawing that the browser will do
  #styled = false;
  #complete = false; // the last drawing had everything
  #loaded = false;
  #moving = false;
  #zooming = false;
  #input;
  #pointing = new AbortController();
  #controls;
  #layerListeners = new LayerListeners(this);
  #asked = false; // the page asks for features
  #removed = false;

  constructor(options) {
    super();
    for (const [name, value] of Object.entries(options)) {
      if (!OPTIONS.includes(name) && value !== undefined) warn(`the option "${name}"`);
    }
    const { container, style, center, zoom, pixelRatio, antialias = false, preserveDrawingBuffer = false, trackResize = true,
      interactive = true, minZoom, maxZoom, clickTolerance = 3, attributionControl = true, customAttribution, bounds, fitBoundsOptions,
      localFontFamily, localIdeographFontFamily = "sans-serif", crossSourceCollisions = true, fadeDuration = 300 } = options;
    this.#container = typeof container === "string" ? document.getElementById(container) : container;
    if (!(this.#container instanceof HTMLElement)) throw new Error(`there is no container "${container}" on the page`);
    const start = center && LngLat.convert(center);
    this.#engine = new Engine();
    this.#engine.limitZoom(minZoom, maxZoom);
    this.#engine.chooseFonts(localFontFamily || "", localIdeographFontFamily || "");
    this.#engine.keepApart(!crossSourceCollisions);
    this.#engine.fade(fadeDuration);
    this.#engine.jump(start, zoom);
    this.#container.classList.add("mapboxgl-map");
    if (getComputedStyle(this.#container).position === "static") this.#container.style.position = "relative";
    this.#holder = document.createElement("div");
    this.#holder.className = "mapboxgl-canvas-container";
    this.#container.append(this.#holder);
    this.#canvas = new Canvas(this.#holder, { antialias, pixelRatio, preserveDrawingBuffer });
    this.#uploads = new Uploads(this.#canvas, (...given) => this.#engine.giveJob(...given));
    this.#canvas.element.addEventListener("webglcontextlost", (event) => event.preventDefault());
    this.#canvas.element.addEventListener("webglcontextrestored", () => {
      this.#canvas.restore();
      this.#engine.renewShapes();
      this.#uploads.forget();
      this.triggerRepaint();
    });
    this.#fit();
    if (bounds) this.jumpTo(this.cameraForBounds(bounds, fitBoundsOptions) ?? {});
    if (trackResize) {
      this.#sizes = new ResizeObserver(() => {
        const { clientWidth, clientHeight } = this.#container;
        const now = this.#canvas.element.style;
        if (now.width !== `${clientWidth}px` || now.height !== `${clientHeight}px`) this.resize();
      });
      this.#sizes.observe(this.#container);
    }
    listenToPointing(this, this.#holder, { tolerance: clickTolerance, signal: this.#pointing.signal, prevented: (event) => {
      if (this.#removed) return;
      // The wheel did nothing yet: its listener in `input.js` comes after this.
      if (event.type === "wheel") event.stopImmediatePropagation();
      else if (["mousedown", "touchstart", "dblclick"].includes(event.type)) this.#input?.letGo();
    } });
    if (interactive) {
      this.#input = new Input(this.#holder, {
        finger: (...given) => this.#engine.finger(...given, this.#size()),
        wheel: (...given) => this.#engine.wheel(...given),
        after: () => this.triggerRepaint(),
      });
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
  getCenter() { return new LngLat(...this.#engine.where(this.#size()).slice(0, 2)); }
  getZoom() { return this.#engine.where(this.#size())[2]; }
  isMoving() { return this.#moving; }
  getMinZoom() { return this.#engine.where(this.#size())[3]; }
  getMaxZoom() { return this.#engine.where(this.#size())[4]; }
  setMinZoom(zoom) { return this.#limitZoom(zoom ?? 0, undefined); }
  setMaxZoom(zoom) { return this.#limitZoom(undefined, zoom ?? 22); }

  isZooming() { return this.#zooming; }
  // The map lies flat with north on top for now.
  getBearing() { return 0; }
  getPitch() { return 0; }

  /** Moves smoothly. `web/trip.js` lists the options. */
  easeTo(options) { return this.#go(false, options); }
  /** Zooms out, goes there, and zooms in again. */
  flyTo(options) { return this.#go(true, options); }
  panTo(center, options) { return this.easeTo({ ...options, center }); }
  zoomTo(zoom, options) { return this.easeTo({ ...options, zoom }); }
  /** Another call before the map is there goes on from where it was going. */
  zoomIn(options) { return this.zoomTo(this.#engine.where(this.#size())[5] + 1, options); }
  zoomOut(options) { return this.zoomTo(this.#engine.where(this.#size())[5] - 1, options); }

  /** Shows what is so many pixels to the right and down. */
  panBy(by, options) {
    const [right, down] = pointOf(by);
    return this.panTo(this.getCenter(), { ...options, offset: [-right, -down] });
  }

  /** Goes to where all of an area can be seen. */
  fitBounds(area, { linear = false, padding, offset, maxZoom, ...rest } = {}) {
    const camera = this.cameraForBounds(area, { padding, offset, maxZoom });
    return camera ? this.#go(!linear, { ...rest, ...camera }) : this;
  }

  /** The `{ center, zoom }` to see all of an area, or `undefined` when the padding leaves no room for it. */
  cameraForBounds(area, options) {
    const found = this.#engine.fit(readFit(area, options), this.#size());
    if (found) return { center: new LngLat(found[0], found[1]), zoom: found[2] };
    console.warn("Rhumb Map: the padding leaves no room for the area");
  }

  /** The area that can be seen. */
  getBounds() {
    const { width, height } = this.#size();
    return new LngLatBounds(this.unproject([0, height]), this.unproject([width, 0]));
  }

  /** The map stays where it is now. */
  stop() {
    if (!this.#removed) this.#tell(this.#engine.stop());
    return this;
  }

  /** Puts a control in a corner of the map, such as "top-right". */
  addControl(control, corner) { this.#controls.add(control, corner); return this; }
  removeControl(control) { this.#controls.remove(control); return this; }
  hasControl(control) { return this.#controls.has(control); }

  /** The credits that the style and its map files want to be shown, as HTML that nobody checked. */
  getCredits() { return this.#engine.written("credits") ?? []; }

  setCenter(center) { return this.jumpTo({ center }); }
  setZoom(zoom) { return this.jumpTo({ zoom }); }

  /** Where a place on the earth is on the map, in pixels of the page. */
  project(place) {
    const [x, y] = this.#engine.point(LngLat.convert(place), this.#size());
    return { x, y };
  }

  /** The place on the earth at a point of the map. */
  unproject(point) { return new LngLat(...this.#engine.place(...pointOf(point), this.#size())); }

  #limitZoom(...limits) {
    const before = this.getZoom();
    this.#engine.limitZoom(...limits);
    const now = this.getZoom();
    return now === before ? this : this.setZoom(now);
  }

  #go(fly, options) {
    const trip = readTrip(fly, options, warn);
    // The page hears the end of one movement before the start of the next.
    this.stop();
    if (this.#removed) return this;
    const events = this.#engine.go(trip, this.#size());
    this.triggerRepaint();
    this.#tell(events);
    return this;
  }

  /** Goes to a place at once. */
  jumpTo({ center, zoom, ...rest }) {
    if (this.#removed) return this;
    for (const name of Object.keys(rest)) warn(`${name} in jumpTo`);
    const events = this.#engine.jump(center && LngLat.convert(center), zoom);
    this.triggerRepaint();
    this.#tell(events);
    return this;
  }

  isStyleLoaded() { return this.#styled; }
  loaded() { return this.#styled && this.#complete && this.#frame === 0; }

  /** Takes a style, or the address of one. */
  setStyle(style) {
    if (this.#removed) return this;
    this.#downloads.stop();
    this.#styled = false;
    this.#engine.image("leave");
    this.#readStyle(style, this.#turn = {});
    return this;
  }

  async #readStyle(style, turn) {
    try {
      // The page can still add listeners after `new Map(...)`, also when the style is there already.
      const json = await (typeof style === "string" ? this.#downloads.text(style) : JSON.stringify(style));
      if (turn !== this.#turn) return;
      const { error, unsupported } = this.#engine.setStyle(json, typeof style === "string" ? style : "");
      if (error) throw new Error(`cannot use this style: ${error}`);
      this.#canvas.forgetShapes();
      this.#uploads.forget();
      unsupported.forEach(warn);
    } catch (error) {
      if (turn === this.#turn) this.fire("error", { error });
      return;
    }
    this.#styled = true;
    this.triggerRepaint();
    this.fire("style.load");
  }

  getStyle() { return this.#engine.written("style"); }
  getLayer(id) { return this.#engine.written("layer", id); }
  getFilter(id) { return this.getLayer(id)?.filter; }
  getPaintProperty(id, name) { return this.getLayer(id)?.paint?.[name]; }
  getLayoutProperty(id, name) { return this.getLayer(id)?.layout?.[name]; }

  /** What a source is, or `undefined`. GeoJSON can be changed with its `setData`. */
  getSource(id) {
    const source = this.#engine.written("source", id);
    if (source?.type !== "geojson") return source && { id, ...source };
    const { data, ...rest } = source;
    const own = { id, ...rest, setData: (data) => { this.#change("setData", id, data); return own; } };
    return own;
  }

  addSource(id, source) { return this.#change("addSource", id, source); }
  removeSource(id) { return this.#change("removeSource", id); }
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
    try { use(); } catch (error) { this.fire("error", { error }); }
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
    const found = this.#engine.query({ box: points?.flatMap(pointOf), layers, filter }, this.#size());
    this.#ask();
    if (typeof found !== "string") return found;
    this.fire("error", { error: new Error(`queryRenderedFeatures: ${found}`) });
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
    if (this.#removed) return;
    this.#removed = true;
    this.#downloads.stop();
    this.#loads.stop();
    this.#turn = undefined;
    this.#sizes?.disconnect();
    this.#pointing.abort();
    this.#layerListeners.stop();
    this.#controls.stop();
    this.#input?.stop();
    cancelAnimationFrame(this.#frame);
    this.#canvas.remove();
    this.#engine.remove();
    this.#holder.remove();
    this.#container.classList.remove("mapboxgl-map");
    this.fire("remove");
  }

  /** Downloads a part of a map file, and draws again with it. */
  async #bring({ number, url, start, end, picture, raster, tile }) {
    if (tile && !raster) this.#engine.expectWork();
    try {
      const part = await this.#downloads.part(url, start, end, number, raster || tile);
      if (!part) return;
      if (part.missing) this.#engine.refuse(number, "");
      else if (!picture) this.#engine.give(number, part.whole, part.bytes);
      else if (raster) {
        if (part.bytes.length === 0) { this.#engine.give(number, true, part.bytes); return this.triggerRepaint(); }
        const bitmap = await createImageBitmap(new Blob([part.bytes]));
        const { width, height } = bitmap;
        try {
          if (this.#removed) return;
          if (!(width > 0 && height > 0 && width <= 4096 && height <= 4096)) throw new Error(`a tile of ${width} by ${height} pixels cannot be used`);
          this.#canvas.addRaster(number, bitmap);
        } finally {
          bitmap.close();
        }
        this.#engine.givePicture(number, { width, height });
      } else {
        const pixels = await readPicture(part.bytes);
        if (this.#removed) return;
        this.#pictures.add(number, pixels);
        this.#engine.givePicture(number, pixels);
      }
    } catch (error) {
      if (this.#removed) return;
      this.#engine.refuse(number, error.message);
    }
    this.triggerRepaint();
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

  #tell(events) {
    for (const type of events) {
      if (this.#removed) return;
      if (type === "movestart") this.#moving = true;
      if (type === "moveend") this.#moving = false;
      if (type === "zoomstart") this.#zooming = true;
      if (type === "zoomend") this.#zooming = false;
      this.fire(type);
    }
  }

  #draw(time = performance.now()) {
    cancelAnimationFrame(this.#frame);
    this.#frame = 0;
    const size = this.#size();
    this.#tell(this.#engine.goOn(time, size));
    if (this.#removed) return;
    if (this.#moving) this.triggerRepaint();
    // A map that moves has to keep up with the screen, and shows larger or smaller tiles for a moment.
    if (this.#uploads.send((this.#moving ? 2 : 8) * 1024 * 1024)) this.triggerRepaint();
    if (this.#engine.prepare(size, this.#moving ? 4 : 12)) this.triggerRepaint();
    const { steps, complete } = this.#engine.draw(size, this.#canvas.ratio);
    if (this.#engine.isFading()) this.triggerRepaint();
    const { downloads, jobs, shapes, gone, gone_pictures, cancel, missing_images, unsupported, problems } = this.#engine.news();
    for (const number of cancel) this.#downloads.cancel(number);
    for (const { number, each, points } of shapes) this.#canvas.addShape(number, each, points);
    for (const number of gone) this.#canvas.dropShape(number);
    for (const number of gone_pictures) { this.#pictures.drop(number); this.#canvas.dropRaster(number); }
    this.#canvas.draw(steps, this.#pictures);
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
    if (!this.#styled || !this.#complete || this.#removed) return;
    if (!this.#loaded) {
      this.#loaded = true;
      this.fire("load");
    }
    if (this.#frame === 0) this.fire("idle");
  }
}
