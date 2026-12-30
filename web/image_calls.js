// The calls of a page that manage images for a map's style. What the atlas knows is worked out in `pkg/images`.
import { Downloads } from "./downloads.js";
import { loadPicture, Pictures, pixelsOf } from "./pictures.js";
import { StyleCalls } from "./style_calls.js";

export class ImageCalls extends StyleCalls {
  #engine;
  #context;

  constructor(engine, context) {
    super(engine, context);
    this.#engine = engine;
    this.#context = context;
    this._pictures = new Pictures();
    this._loads = new Downloads(context.transformRequest, true, engine);
  }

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
    return found ? { data: this._pictures.part(found), pixelRatio: found.pixelRatio, sdf: found.sdf } : undefined;
  }

  /** Downloads a picture for `addImage`. It comes as `data` of what is promised, or in a call of `done(error, picture)`. */
  loadImage(url, done) {
    const coming = loadPicture(this._loads, url);
    if (!done) return coming;
    coming.then(({ data }) => done(null, data), done);
  }

  #putImage(what, name, image, options) {
    return this.#tryImage(() => {
      const pixels = pixelsOf(image);
      this._pictures.add(this.#engine.image(what, name, { ...options, width: pixels.width, height: pixels.height }), pixels);
    });
  }

  #tryImage(use) {
    if (this.#context.isRemoved()) return this;
    try { use(); this.#context.imageChanged(); } catch (error) { this.fire("error", { error }); }
    this.triggerRepaint();
    return this;
  }
}
