// Made-up GeoJSON with a bit of everything: long lines with many points, over the edge of the world too, areas with holes, and
// points, in collections and lists.

const steps = (count, make) => Array.from({ length: count + 1 }, (_, i) => make(i / count));
const wave = (lon, lat, wide, high, turns, count) => steps(count, (t) => {
  const small = Math.sin(t * turns * 47) * high * 0.05 + Math.sin(t * turns * 1021) * high * 0.004;
  return [lon + wide * t, lat + Math.sin(t * turns * 6.283) * high + small];
});
/** A closed ring with a rough edge. `way` is -1 for one that goes round the other way. */
const blob = (lon, lat, size, count, way = 1) => {
  const ring = steps(count, (t) => {
    const far = size * (1 + 0.2 * Math.sin(t * 6.283 * 7) + 0.02 * Math.sin(t * 6.283 * 151));
    return [lon + way * far * Math.cos(t * 6.283185307), lat + 0.7 * far * Math.sin(t * 6.283185307)];
  });
  return [...ring.slice(0, -1), ring[0]];
};
const feature = (kind, type, coordinates, more) => ({ type: "Feature", properties: { kind, ...more }, geometry: { type, coordinates } });

export const ownData = JSON.stringify({
  type: "FeatureCollection",
  features: [
    feature("wave", "LineString", wave(-170, 20, 330, 25, 3, 20000), { level: 1 }),
    feature("over the edge", "LineString", wave(150, -30, 70, 10, 2, 500), { level: 2 }),
    feature("many", "MultiLineString", steps(8, (t) => wave(-60 + 40 * t, -50 + 40 * t, 25, 2, 4, 300)), { level: 3 }),
    feature("area", "Polygon", [blob(20, 10, 18, 4000), blob(20, 10, 6, 500, -1)], { level: 2 }),
    feature("areas", "MultiPolygon", [[blob(-100, 50, 10, 300)], [blob(-120, -20, 15, 3000), blob(-122, -22, 4, 40)], [blob(178, 5, 9, 200)]], { level: 1 }),
    feature("dots", "MultiPoint", steps(40, (t) => [-80 + 200 * t, 60 * Math.cos(9 * t)]), { level: 3 }),
    feature("dot", "Point", [0, 0, 100], { level: 4 }),
    { type: "Feature", properties: null, geometry: null },
    { type: "Feature", id: 7, properties: { kind: "both", level: 4 }, geometry: { type: "GeometryCollection", geometries: [
      { type: "Point", coordinates: [-30, 30] }, { type: "LineString", coordinates: [[-30, 30], [-10, 45], [-5, 20]] }] } },
  ],
});
