/** From `[x, y]` or `{ x, y }`. */
export const pointOf = (point) => Array.isArray(point) ? point : [point.x, point.y];

/** A point on the screen, in pixels of the page. */
export class Point {
  constructor(x, y) { this.x = x; this.y = y; }

  /** From a `Point`, `[x, y]` or `{ x, y }`. */
  static convert(a) {
    if (a instanceof Point) return a;
    if (Array.isArray(a)) return new Point(a[0], a[1]);
    if (a && typeof a === "object" && "x" in a && "y" in a) return new Point(a.x, a.y);
    throw new Error("a point is a Point, [x, y] or { x, y }");
  }

  clone() { return new Point(this.x, this.y); }
  add(p) { return new Point(this.x + p.x, this.y + p.y); }
  sub(p) { return new Point(this.x - p.x, this.y - p.y); }
  mult(k) { return new Point(this.x * k, this.y * k); }
  div(k) { return new Point(this.x / k, this.y / k); }
  multByPoint(p) { return new Point(this.x * p.x, this.y * p.y); }
  divByPoint(p) { return new Point(this.x / p.x, this.y / p.y); }
  rotate(angle) {
    const cos = Math.cos(angle), sin = Math.sin(angle);
    return new Point(this.x * cos - this.y * sin, this.x * sin + this.y * cos);
  }
  rotateAround(angle, p) { return this.sub(p).rotate(angle).add(p); }
  matMult(m) { return new Point(m[0] * this.x + m[2] * this.y + m[4], m[1] * this.x + m[3] * this.y + m[5]); }
  unit() {
    const mag = this.mag();
    return mag > 0 ? new Point(this.x / mag, this.y / mag) : this.clone();
  }
  perp() { return new Point(-this.y, this.x); }
  round() { return new Point(Math.round(this.x), Math.round(this.y)); }
  mag() { return Math.hypot(this.x, this.y); }
  equals(p) { return this.x === p.x && this.y === p.y; }
  dist(p) { return Math.hypot(this.x - p.x, this.y - p.y); }
  distSqr(p) { const dx = this.x - p.x, dy = this.y - p.y; return dx * dx + dy * dy; }
  angle() { return Math.atan2(this.y, this.x); }
  angleTo(p) { return Math.atan2(p.y - this.y, p.x - this.x); }
  angleWith(p) { return this.angleWithSep(p.x, p.y); }
  angleWithSep(x, y) { return Math.atan2(this.x * y - this.y * x, this.x * x + this.y * y); }
}
