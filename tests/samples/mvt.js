// Writes a tile as a Mapbox Vector Tile, so that MapLibre can draw the made-up samples too.
// https://github.com/mapbox/vector-tile-spec

const varint = (n) => { const bytes = []; for (; n > 127; n = Math.floor(n / 128)) bytes.push((n % 128) | 128); return [...bytes, n]; };
const zigzag = (n) => (n < 0 ? -2 * n - 1 : 2 * n);
const number = (field, n) => [...varint(8 * field), ...varint(n)];
const block = (field, bytes) => [...varint(8 * field + 2), ...varint(bytes.length), ...bytes];

/** `layers` are those of one place in the samples' JSON. */
export const encode = (layers) => Buffer.from(layers.flatMap(({ name, extent, version, features }) => {
  const names = [];
  const values = [];
  const place = (list, item) => { if (!list.includes(item)) list.push(item); return list.indexOf(item); };
  const shapes = features.flatMap(({ type, id, properties = {}, parts }) => block(2, [
    ...(id === undefined ? [] : number(1, Number(id))),
    ...block(2, Object.entries(properties).flatMap(([key, value]) => [...varint(place(names, key)), ...varint(place(values, value))])),
    ...number(3, type), ...block(4, type === 1 ? dots(parts) : ways(parts, type === 3)),
  ]));
  return block(3, [
    ...number(15, version), ...block(1, text(name)), ...shapes, ...names.flatMap((key) => block(3, text(key))),
    ...values.flatMap((value) => block(4, written(value))), ...number(5, extent),
  ]);
}));

const text = (words) => [...Buffer.from(words)];
/** A property: text, a number of 64 bits, or true or false. */
function written(value) {
  if (typeof value === "string") return block(1, text(value));
  if (typeof value === "boolean") return number(7, value ? 1 : 0);
  return [8 * 3 + 1, ...new Uint8Array(new Float64Array([value]).buffer)];
}

/** Goes from place to place, starting at 0, 0. */
function mover() {
  let [x, y] = [0, 0];
  return ([toX, toY]) => {
    const step = [zigzag(toX - x), zigzag(toY - y)];
    [x, y] = [toX, toY];
    return step;
  };
}

const dots = (parts) => [8 * parts.flat().length + 1, ...parts.flat().flatMap(mover())].flatMap(varint);

function ways(parts, closed) {
  const move = mover();
  return parts.flatMap(([first, ...rest]) => [8 + 1, ...move(first), 8 * rest.length + 2, ...rest.flatMap(move), ...(closed ? [8 + 7] : [])]).flatMap(varint);
}
