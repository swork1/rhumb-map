import assert from "node:assert/strict";
import { test } from "node:test";
import { Point, pointOf } from "./point.js";

const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} is not ${b}`);

test("a point converts from a point, a pair or an object", () => {
  const p = new Point(3, 4);
  assert.equal(Point.convert(p), p);
  assert.deepEqual(Point.convert([5, 6]), new Point(5, 6));
  assert.deepEqual(Point.convert({ x: 7, y: 8 }), new Point(7, 8));
  assert.deepEqual(pointOf(p), [3, 4]);
  assert.throws(() => Point.convert("x"));
});

test("math on a point gives a new point", () => {
  const p = new Point(3, 4);
  assert.deepEqual(p.clone(), p);
  assert.notEqual(p.clone(), p);
  assert.deepEqual(p.add({ x: 1, y: 2 }), new Point(4, 6));
  assert.deepEqual(p.sub({ x: 1, y: 2 }), new Point(2, 2));
  assert.deepEqual(p.mult(2), new Point(6, 8));
  assert.deepEqual(p.div(2), new Point(1.5, 2));
  assert.deepEqual(p.multByPoint({ x: 2, y: 3 }), new Point(6, 12));
  assert.deepEqual(p.divByPoint({ x: 2, y: 4 }), new Point(1.5, 1));
  assert.deepEqual(new Point(3.4, 4.6).round(), new Point(3, 5));
  assert.deepEqual(p.clone(), new Point(3, 4));
});

test("a point turns around the origin, another point and a matrix", () => {
  const p = new Point(1, 0);
  const turned = p.rotate(Math.PI / 2);
  near(turned.x, 0);
  near(turned.y, 1);
  const around = p.rotateAround(Math.PI / 2, new Point(2, 1));
  near(around.x, 3);
  near(around.y, 0);
  assert.deepEqual(new Point(2, 3).matMult([2, 1, 0, 3]), new Point(7, 9));
  const rotated = new Point(1, 0).matMult([0, -1, 1, 0]);
  near(rotated.x, 0);
  near(rotated.y, 1);
  const perp = p.perp();
  near(perp.x, 0);
  near(perp.y, 1);
  const unit = new Point(3, 4).unit();
  near(unit.x, 0.6);
  near(unit.y, 0.8);
  assert.deepEqual(new Point(0, 0).unit(), new Point(0, 0));
});

test("lengths and angles", () => {
  const p = new Point(3, 4);
  assert.equal(p.mag(), 5);
  assert.equal(new Point(3, 4).dist(new Point(0, 0)), 5);
  assert.equal(p.distSqr(new Point(0, 0)), 25);
  assert.ok(p.equals(new Point(3, 4)) && !p.equals(new Point(4, 3)));
  near(new Point(1, 0).angle(), 0);
  near(new Point(0, 1).angleTo(new Point(0, 0)), Math.PI / 2);
  near(new Point(0, 0).angleTo(new Point(0, 1)), -Math.PI / 2);
  near(new Point(1, 0).angleWith(new Point(0, 1)), Math.PI / 2);
  near(new Point(1, 0).angleWithSep(0, 1), Math.PI / 2);
});
