// Pictures that lie between four places: sources of type `image`, `canvas` and `video`. The page has the pixels of all but those with an address.

/** For `JSON.stringify`: the style has only the ids of canvases. */
export const withoutElements = (name, value) => (value instanceof Element ? value.id : value);

export class Placed {
  #all = new Map(); // id of a source to { element, playing, number, warp }
  #engine;
  #change;
  #add;
  #repaint;

  /** `change` changes the style, and `add(number, image)` gives pixels to the map. */
  constructor(engine, change, add, repaint) { [this.#engine, this.#change, this.#add, this.#repaint] = [engine, change, add, repaint]; }

  /** Remembers the canvas of a source. */
  take(id, source) {
    if (source?.canvas instanceof Element) this.#all.set(id, { element: source.canvas, playing: source.animate ?? true });
  }

  #find(id) {
    let own = this.#all.get(id);
    if (own) return own;
    const { type, canvas, animate, urls = [] } = this.#engine.written("source", id) ?? {};
    if (type === "canvas") own = { element: document.getElementById(canvas), playing: animate ?? true };
    else if (type === "video") own = { element: videoOf(urls, this.#repaint) };
    else own = {};
    this.#all.set(id, own);
    return own;
  }

  /** Gives the map the pixels that it asked for. Without any, the map goes on without them. */
  async bring(number, id) {
    const own = this.#find(id);
    if (!own.element) return this.#engine.withText("map_refuse", "", BigInt(number));
    if (own.element.readyState < 2) await new Promise((done, fail) => {
      own.element.addEventListener("loadeddata", done, { once: true });
      own.element.lastElementChild.addEventListener("error", () => fail(new Error("no video can be played")));
    });
    if (this.#all.get(id) !== own) return; // The source is gone.
    own.number = number;
    this.#add(number, own.element);
    this.#repaint();
  }

  /** Sends what moves again. Returns whether anything does. */
  follow() {
    let any = false;
    for (const { element, playing, number } of this.#all.values()) {
      if (!number || !(playing || element.paused === false)) continue;
      this.#add(number, element);
      any = true;
    }
    return any;
  }

  /** The map does not need this picture any more. */
  drop(number) { for (const own of this.#all.values()) if (own.number === number) own.number = undefined; }

  forget(id) {
    this.#all.get(id)?.element?.pause?.();
    this.#all.delete(id);
  }

  /** The map has another style, with these sources. */
  startOver(sources = {}) {
    for (const id of this.#all.keys()) this.forget(id);
    for (const [id, source] of Object.entries(sources)) this.take(id, source);
  }

  /** What a page gets when it asks for such a source. */
  source(id, written) {
    const change = this.#change;
    const own = this.#find(id);
    const source = {
      id, ...written,
      serialize: () => this.#engine.written("source", id),
      setCoordinates(coordinates) { change("setImage", id, { coordinates }); source.coordinates = coordinates; return source; },
      getWarp: () => own.warp ?? "auto",
      setWarp(warp) { change("setImage", id, { warp }); own.warp = warp; return source; },
    };
    if (written.type === "image") source.updateImage = ({ url, image, coordinates = source.coordinates }) => {
      if (!url && !image) return source;
      own.element = image;
      change("setImage", id, { ...(image ? { image: true } : { url }), coordinates });
      return Object.assign(source, { url, coordinates });
    };
    if (written.type === "canvas") Object.assign(source, {
      getCanvas: () => own.element,
      play: () => { own.playing = true; this.#repaint(); },
      pause: () => {
        if (own.playing && own.number) this.#add(own.number, own.element);
        own.playing = false;
      },
    });
    if (written.type === "video") Object.assign(source, {
      getVideo: () => own.element,
      play() { own.element.play(); },
      pause() { own.element.pause(); },
      seek(seconds) { own.element.currentTime = seconds; },
    });
    return source;
  }
}

function videoOf(urls, begin) {
  const video = document.createElement("video");
  Object.assign(video, { muted: true, loop: true, playsInline: true, crossOrigin: "anonymous" });
  video.addEventListener("playing", begin);
  video.append(...urls.map((src) => Object.assign(document.createElement("source"), { src })));
  video.play().catch(() => {}); // The browser may not want to, or the video cannot be had, which is said elsewhere.
  return video;
}
