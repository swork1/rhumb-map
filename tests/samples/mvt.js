// Writes the areas and lines of a tile as a Mapbox Vector Tile, so that MapLibre can draw the made-up samples too.
// https://github.com/mapbox/vector-tile-spec

const varint = (n) => { const bytes = []; for (; n > 127; n = Math.floor(n / 128)) bytes.push((n % 128) | 128); return [...bytes, n]; };
const zigzag = (n) => (n < 0 ? -2 * n - 1 : 2 * n);
const number = (field, n) => [...varint(8 * field), ...varint(n)];
const block = (field, bytes) => [...varint(8 * field + 2), ...varint(bytes.length), ...bytes];

/** `layers` are those of one place in the samples' JSON. */
export const encode = (layers) => Buffer.from(layers.flatMap(({ name, extent, version, features }) => block(3, [
  ...number(15, version), ...block(1, [...Buffer.from(name)]), ...number(5, extent),
  ...features.filter(({ type }) => type > 1).flatMap(({ type, parts }) => block(2, [...number(3, type), ...block(4, ways(parts, type === 3))])),
])));

function ways(parts, closed) {
  let [x, y] = [0, 0];
  const move = ([toX, toY]) => {
    const step = [zigzag(toX - x), zigzag(toY - y)];
    [x, y] = [toX, toY];
    return step;
  };
  return parts.flatMap(([first, ...rest]) => [8 + 1, ...move(first), 8 * rest.length + 2, ...rest.flatMap(move), ...(closed ? [8 + 7] : [])]).flatMap(varint);
}
