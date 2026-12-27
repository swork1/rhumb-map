/** From `[x, y]` or `{ x, y }`. */
export const pointOf = (point) => Array.isArray(point) ? point : [point.x, point.y];
