# Third-party notices

## In the library

The WebAssembly has the code of [Rhumb Tile](https://github.com/swork1/rhumb-tile) that cuts areas into triangles. It follows [Earcut](https://github.com/mapbox/earcut) closely:

> ISC License
>
> Copyright (c) 2026, Mapbox
>
> Permission to use, copy, modify, and/or distribute this software for any purpose with or without fee is hereby granted, provided that the above copyright notice and this permission notice appear in all copies.
>
> THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.

`pkg/symbol/middle.blood`, which finds the middle of an area, follows [Polylabel](https://github.com/mapbox/polylabel) closely:

> ISC License
>
> Copyright (c) 2026 Mapbox
>
> Permission to use, copy, modify, and/or distribute this software for any purpose
> with or without fee is hereby granted, provided that the above copyright notice
> and this permission notice appear in all copies.
>
> THE SOFTWARE IS PROVIDED "AS IS" AND ISC DISCLAIMS ALL WARRANTIES WITH REGARD TO
> THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS.
> IN NO EVENT SHALL ISC BE LIABLE FOR ANY SPECIAL, DIRECT, INDIRECT, OR
> CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS OF USE, DATA
> OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS
> ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS
> SOFTWARE.

Formulas and constants of what is drawn can follow [MapLibre GL JS](https://github.com/maplibre/maplibre-gl-js), so that the pictures match. The code is our own. [Followed, not copied](#followed-not-copied) says where.

> Copyright (c) 2023, MapLibre contributors
>
> All rights reserved.
>
> Redistribution and use in source and binary forms, with or without modification,
> are permitted provided that the following conditions are met:
>
>     * Redistributions of source code must retain the above copyright notice,
>       this list of conditions and the following disclaimer.
>     * Redistributions in binary form must reproduce the above copyright notice,
>       this list of conditions and the following disclaimer in the documentation
>       and/or other materials provided with the distribution.
>     * Neither the name of MapLibre GL JS nor the names of its contributors
>       may be used to endorse or promote products derived from this software
>       without specific prior written permission.
>
> THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS
> "AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT
> LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR
> A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT OWNER OR
> CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL,
> EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO,
> PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR
> PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF
> LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING
> NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS
> SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.

> Contains code from mapbox-gl-js v1.13 and earlier
>
> Version v1.13 of mapbox-gl-js and earlier are licensed under a BSD-3-Clause license
>
> Copyright (c) 2020, Mapbox
> Redistribution and use in source and binary forms, with or without modification,
> are permitted provided that the following conditions are met:
>
> * Redistributions of source code must retain the above copyright notice,
>   this list of conditions and the following disclaimer.
> * Redistributions in binary form must reproduce the above copyright notice,
>   this list of conditions and the following disclaimer in the documentation
>   and/or other materials provided with the distribution.
> * Neither the name of Mapbox GL JS nor the names of its contributors
>   may be used to endorse or promote products derived from this software
>   without specific prior written permission.
>
> THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS
> "AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT
> LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR
> A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT OWNER OR
> CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL,
> EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO,
> PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR
> PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF
> LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING
> NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS SOFTWARE,
> EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.

## Only for tests

The tests download these, and compare our pictures with theirs:

| What | License | Used for |
| --- | --- | --- |
| [MapLibre GL JS](https://github.com/maplibre/maplibre-gl-js) | [BSD-3-Clause and others](https://github.com/maplibre/maplibre-gl-js/blob/main/LICENSE.txt) | Its render tests, and the library itself to draw our sample maps for comparison and to check our test script |
| [pixelmatch](https://github.com/mapbox/pixelmatch) | [ISC](https://github.com/mapbox/pixelmatch/blob/main/LICENSE) | Comparing two pictures |

The `streets` sample map that the tests download from [Rhumb Tile](https://github.com/swork1/rhumb-tile) is © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), under the [Open Database License](https://opendatacommons.org/licenses/odbl/).

## Followed, not copied

How `pkg/graphics/` softens edges and circles, how it draws letters and icons that can have any color, how `pkg/symbol/lines.blood` breaks text into lines, where `pkg/line/line.blood` changes from one kind of turn to another, how both draw dashes, how `pkg/symbol/bend.blood` spaces the circles along words, and the lines of `pkg/view/helps.blood` and `pkg/view/symbols/boxes.blood`, follow what MapLibre GL JS does, so that the pictures match. No code was copied.

How `pkg/view/symbols/placing.blood` and `pkg/view/symbols/projected.blood` project line-label vertices over 3D ground and move icons along lines follows MapLibre GL JS's `src/symbol/projection.ts` (`projectTileCoordinatesToLabelPlane`, `placeGlyphAlongLine`). No code was copied.

How `pkg/view/symbols/placing.blood` finds room for line labels and variable anchors on tilted maps, and how `pkg/graphics/squares.blood` places icons and words on them, follow MapLibre GL JS's `src/symbol/collision_index.ts`, `src/symbol/placement.ts`, `src/style/style_layer/variable_text_anchor.ts` and `src/shaders/glsl/symbol_*.vertex.glsl`. No code was copied.

How `pkg/symbol/along.blood` cuts tiles that are shown larger into parts before it finds places along lines (`src/source/vector_tile_overzoomed.ts`), how `pkg/symbol/routes.blood` picks the line that goes on at a fork (`src/symbol/merge_lines.ts`), how `pkg/symbol/stretch.blood` rounds proportional `icon-text-fit` sizes up (`src/symbol/shaping.ts`) and how `pkg/style/read/symbol.blood` and `pkg/view/symbols/placing.blood` keep `symbol-z-order: "auto"` placing in source order (`src/symbol/placement.ts`, `src/style/pauseable_placement.ts`) follow what MapLibre GL JS does. No code was copied.

How `pkg/view/query/building_hit.blood` finds buildings under a point or box, how `pkg/view/buildings.blood` draws patterned buildings in two passes, and how `web/buildings.js` lights patterns follow what MapLibre GL JS does, so that the pictures and answers match. No code was copied.

How `pkg/graphics/heatmap.blood` and `pkg/view/heatmap.blood` draw heatmaps follows MapLibre GL JS's heatmap shaders and drawing: the Gaussian kernel, the size of its square, the quarter-size picture, and the color ramp. No code was copied.

How a whole layer goes to a picture first, and which ways to blend the graphics card does by itself, follows MapLibre GL JS. The formulas in `pkg/graphics/layers.blood` are those of [Compositing and Blending Level 1](https://www.w3.org/TR/compositing-1/). No code was copied.

How `pkg/graphics/relief.blood` finds the height of a pixel and its color between two stops follows MapLibre GL JS. No code was copied.

How `pkg/geojson/clusters.blood` joins points zoom by zoom, and which points a cluster takes in, follows [Supercluster](https://github.com/mapbox/supercluster), so that the clusters match. No code was copied.

When `pkg/view/placed.blood` bends a picture between four places like rubber instead of tilting it, and by how much, follows MapLibre GL JS. How a picture is tilted is in Paul S. Heckbert, [Fundamentals of Texture Mapping and Image Warping](https://www.cs.cmu.edu/~ph/texfund/texfund.pdf). No code was copied.

How `pkg/letters/drawn.blood` treats pixels that a letter fills in part comes from [TinySDF](https://github.com/mapbox/tiny-sdf), and how it finds distances from Felzenszwalb and Huttenlocher, [Distance Transforms of Sampled Functions](https://www.theoryofcomputing.org/articles/v008a019/). No code was copied.

How `pkg/graphics/hillshade.blood` and `pkg/view/hills/` shade hills, scale slopes at low zooms and treat tile borders follows MapLibre GL JS's hillshade and hillshade-prepare shaders and its hillshade drawing, for the formulas, constants and drawing order. No code was copied.

How `Data.update` in `pkg/geojson/update.blood` removes, adds and changes features follows the order of MapLibre GL JS's `src/source/geojson_source_diff.ts`. No code was copied.

How `Camera.from_to` in `pkg/camera/eye.blood`, `getCameraTargetElevation` in `web/moves.js`, and the `dragPan` glide options in `pkg/gesture/glide.blood` follow MapLibre GL JS's `src/camera/mercator_camera_solver.ts`, `src/ui/map.ts`, `src/ui/handler/shim/drag_pan.ts`, and `src/ui/handler_inertia.ts` for their formulas and defaults. No code was copied.

The list of color names in `pkg/color/names.blood` comes from [CSS Color Level 4](https://www.w3.org/TR/css-color-4/#named-colors). The numbers in `pkg/color/spaces.blood` come from there too, and from Björn Ottosson's [description of Oklab](https://bottosson.github.io/posts/oklab/).
