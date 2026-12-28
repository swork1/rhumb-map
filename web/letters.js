// Draws single letters with the fonts of the device, for styles without letter files. `pkg/letters/drawn.blood` turns them into shapes.

const SIDE = 256; // Pixels. It has to be the most that `drawn.blood` takes.
let drawing; // for all maps

/** How much of each pixel a letter fills, and how large it is, as `Measure` in `drawn.blood` says. */
export function drawLetter(letter, font) {
  drawing ??= new OffscreenCanvas(SIDE, SIDE).getContext("2d", { willReadFrequently: true });
  drawing.font = font;
  const measured = drawing.measureText(letter);
  const left = Math.floor(-measured.actualBoundingBoxLeft);
  const top = Math.ceil(measured.actualBoundingBoxAscent);
  const side = (length) => Math.min(Math.max(Math.ceil(length), 0), SIDE);
  const width = side(measured.actualBoundingBoxRight - left);
  const height = side(measured.actualBoundingBoxDescent + top);
  const size = { width, height, left, top, advance: measured.width };
  if (width === 0 || height === 0) return { ...size, width: 0, height: 0, filled: new Uint8Array() };
  drawing.clearRect(0, 0, SIDE, SIDE);
  drawing.fillText(letter, -left, top);
  const { data } = drawing.getImageData(0, 0, width, height);
  return { ...size, filled: Uint8Array.from({ length: width * height }, (_, i) => data[4 * i + 3]) };
}
