// Draws words and letters with the fonts of the device, for styles without letter files. `pkg/letters/drawn.blood` turns them into shapes.

const MOST_WIDTH = 1024; // Pixels. It has to be the most that `drawn.blood` takes.
const MOST_HEIGHT = 256;
let drawing; // for all maps

/** How much of each pixel a letter fills, and how large it is, as `Measure` in `drawn.blood` says. */
export function drawLetter(letter, font) {
  drawing ??= new OffscreenCanvas(MOST_WIDTH, MOST_HEIGHT).getContext("2d", { willReadFrequently: true });
  drawing.font = font;
  const measured = drawing.measureText(letter);
  const left = Math.floor(-measured.actualBoundingBoxLeft);
  const top = Math.ceil(measured.actualBoundingBoxAscent);
  const inside = (length, most) => Math.min(Math.max(Math.ceil(length), 0), most);
  const width = inside(measured.actualBoundingBoxRight - left, MOST_WIDTH);
  const height = inside(measured.actualBoundingBoxDescent + top, MOST_HEIGHT);
  const size = { width, height, left, top, advance: measured.width };
  if (width === 0 || height === 0) return { ...size, width: 0, height: 0, filled: new Uint8Array() };
  drawing.clearRect(0, 0, width, height);
  drawing.fillText(letter, -left, top);
  const { data } = drawing.getImageData(0, 0, width, height);
  return { ...size, filled: Uint8Array.from({ length: width * height }, (_, i) => data[4 * i + 3]) };
}

let segmenter;

/** Puts a zero-width space between the words of scripts that do not write spaces, so that lines can break there. */
export function splitWords(text) {
  if (typeof Intl === "undefined" || !Intl.Segmenter) return text;
  segmenter ??= new Intl.Segmenter(undefined, { granularity: "word" });
  let out = "", first = true, held = false;
  for (const { segment } of segmenter.segment(text)) {
    if (!first && !held) out += "\u200B";
    out += segment;
    held = segment.endsWith("\u1039");
    first = false;
  }
  return out;
}
