// The drawing steps, and the programs that some of them draw with.

/** The numbers of the steps, as `pkg/view/drawing.blood` has them. */
export const [CLEAR, COVER, TILE, NO_TILES, TRIANGLES, EDGES, LINES, TABLE, TRIANGLES_BY, EDGES_BY, LINES_BY, DASHES, DASHED, CIRCLES, CIRCLES_BY,
  ATLAS, PUT, SQUARES, SQUARES_BY, PUT_LETTER, TIME, RASTER, OFFSET, PATTERN, PATTERN_BY, LINE_PAT, SORT, TILT, PICTURE, PICTURE_DONE, DRAPE, SKY, HEIGHTS, STAND, BUILDINGS, SEEN_THROUGH,
  BUILDINGS_PAT, _38, HILLSHADE, SLOPES] = Array.from({ length: 40 }, (_, i) => i + 1);
// No steps of their own.
export const [BUILDINGS_BY, BUILDINGS_BY_PAT] = [-BUILDINGS, -BUILDINGS_PAT];
export const [HEATMAP_BEGIN, HEATMAP_POINTS, HEATMAP_COLORS, HEATMAP_DRAW] = [43, 44, 45, 46];

/** The program for each step in `pkg/graphics/programs.blood`, and what is defined for it. With `BY`, the looks are in a table. */
export const PROGRAMS = {
  [COVER]: ["area"], [TRIANGLES]: ["area"], [TRIANGLES_BY]: ["area", "BY 0"],
  [EDGES]: ["outline"], [EDGES_BY]: ["outline", "BY 1"],
  [LINES]: ["line"], [LINES_BY]: ["line", "BY 0"],
  [CIRCLES]: ["circle"], [CIRCLES_BY]: ["circle", "BY 0"],
  [SQUARES]: ["square"], [SQUARES_BY]: ["square", "BY 0"],
  [PATTERN]: ["pattern"], [PATTERN_BY]: ["pattern", "BY 0"],
  [BUILDINGS]: ["building"], [BUILDINGS_BY]: ["building", "BY 0"], [BUILDINGS_PAT]: ["building", "PAT"], [BUILDINGS_BY_PAT]: ["building", "PAT", "BY 0"],
  [RASTER]: ["picture"], [SKY]: ["sky"], [HILLSHADE]: ["hillshade"], [SLOPES]: ["slopes"],
  [HEATMAP_POINTS]: ["heatmap points"], [-HEATMAP_POINTS]: ["heatmap points", "BY 0"], [HEATMAP_DRAW]: ["heatmap"],
};
