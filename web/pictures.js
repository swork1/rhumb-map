// The pictures of a map: sheets of icons, and images that the page adds. The WebAssembly knows what is in them, by their number.

const MOST = 8192; // pixels on a side

/** How large a picture, a canvas or a video is, if we can use it. */
export function sizeOf(image) {
  const width = image.videoWidth ?? image.naturalWidth ?? image.width;
  const height = image.videoHeight ?? image.naturalHeight ?? image.height;
  if (!(width > 0 && height > 0 && width <= MOST && height <= MOST)) throw new Error(`a picture of ${width} by ${height} pixels cannot be used`);
  return { width, height };
}

/** The pixels of what a page can add: an element, an `ImageBitmap`, an `ImageData`, or an object with a width, height and data. */
export function pixelsOf(image) {
  const { width, height } = image.data ? image : sizeOf(image);
  const { data } = image;
  if (data) {
    if (data.length !== 4 * width * height) throw new Error(`${width} by ${height} pixels need ${4 * width * height} bytes, not ${data.length}`);
    return { width, height, data: new Uint8ClampedArray(data) };
  }
  const canvas = new OffscreenCanvas(width, height);
  const drawing = canvas.getContext("2d", { willReadFrequently: true });
  drawing.drawImage(image, 0, 0, width, height);
  return drawing.getImageData(0, 0, canvas.width, canvas.height);
}

/** The pixels of a file, such as a PNG. The options are those of `createImageBitmap`. */
export async function readPicture(bytes, options) {
  const image = await createImageBitmap(new Blob([bytes]), options);
  try {
    return pixelsOf(image);
  } finally {
    image.close();
  }
}

/** Downloads a picture for a page. */
export async function loadPicture(downloads, url) {
  try {
    const part = await downloads.part(url, 0, 0, undefined, false, "Image");
    if (!part) throw new Error("the map is gone");
    return { data: await createImageBitmap(new Blob([part.bytes])) };
  } catch (error) {
    throw new Error(`cannot load the image ${url}: ${error.message}`);
  }
}

export class Pictures {
  #all = new Map();

  add(number, pixels) { this.#all.set(number, pixels); }
  get(number) { return this.#all.get(number); }
  drop(number) { this.#all.delete(number); }

  /** A copy of a piece of a picture. */
  part({ picture, x, y, width, height }) {
    const { data, width: whole } = this.#all.get(picture);
    const part = new Uint8ClampedArray(4 * width * height);
    for (let row = 0; row < height; row++) {
      const from = 4 * ((y + row) * whole + x);
      part.set(data.subarray(from, from + 4 * width), 4 * row * width);
    }
    return { width, height, data: part };
  }
}
