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

`pkg/symbol/middle.blood`, which finds the middle of an area, follows [Polylabel](https://github.com/mapbox/polylabel), and MapLibre's copy of it in `find_pole_of_inaccessibility.ts`, closely. The distance to the edge of a polygon follows `intersection_tests.ts`, `symbol_layout.ts` and `geojson_source.ts`:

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

These parts do what the named work does, so that the result matches. The code is our own.

From [MapLibre GL JS](https://github.com/maplibre/maplibre-gl-js):

| Ours | What it follows |
| --- | --- |
| `pkg/graphics/` | Soft edges, letters and icons that can have any color, placing them on a tilted map (`symbol_*.vertex.glsl`), dashes, blending whole layers (`image_atlas.ts`, `quads.ts`, `texture.ts`, `draw_symbol.ts`, `shaping.ts`) |
| `pkg/graphics/circles.blood`, `pkg/graphics/ground.blood` | How visible a circle behind hills is, the depth of the ground in a picture, and circles on the globe (`circle.vertex.glsl`, `circle.fragment.glsl`, `_prelude.vertex.glsl`, `draw_circle.ts`) |
| `pkg/graphics/relief.blood` | The height of a pixel, and its color between two stops |
| `pkg/camera/horizon.blood`, `pkg/view/sky.blood` | How far can be seen, and how thick the fog is (`mercator_camera_math.ts`, `sky_program.ts`, `fog.fragment.glsl`) |
| `pkg/camera/covering.blood` | How coarse far tiles are at other fields of view (`covering_tiles.ts`) |
| `pkg/graphics/hillshade.blood`, `pkg/view/hills/` | Shading hills, slopes at low zooms, tile borders |
| `pkg/graphics/heatmap.blood`, `pkg/view/heatmap.blood` | The curve of a point, the size of its square, the smaller picture, the colors |
| `pkg/line/line.blood` | When one kind of turn becomes another, and the slices and spacing of a round turn |
| `pkg/symbol/lines.blood` | Breaking text into lines |
| `pkg/symbol/bend.blood` | Circles along words |
| `pkg/symbol/along.blood` | Cutting tiles that are shown larger (`vector_tile_overzoomed.ts`) |
| `pkg/symbol/routes.blood` | Which line goes on at a fork (`merge_lines.ts`) |
| `pkg/symbol/stretch.blood` | Rounding `icon-text-fit` (`shaping.ts`) |
| `pkg/view/symbols/placing.blood`, `parts.blood`, `projected.blood` | Room and order of labels, cutting tiles shown larger into the tiles whose places they keep, and words along lines on tilted maps and hills (`collision_index.ts`, `collision_feature.ts`, `placement.ts`, `symbol_bucket.ts`, `pauseable_placement.ts`, `projection.ts`, `variable_text_anchor.ts`, `vector_tile_overzoomed.ts`, `tile_manager.ts`, `style.ts`) |
| `pkg/style/read/symbol.blood`, `pkg/view/symbols/squares.blood`, `pkg/graphics/squares.blood` | Raising icons and words above the ground or above zero (`symbol_elevation.ts`, `symbol_layout.ts`) |
| `pkg/style/read/font_faces.blood`, `pkg/letters/faces.blood`, `pkg/view/symbols/words.blood` | Font faces by unicode range, vertical alternates and forms (`font_face_manager.ts`, `glyph_manager.ts`, `shaping.ts`, `tagged_string.ts`, `graphemes.ts`, `unicode_properties.g.ts`, `script_detection.ts`, `verticalize_punctuation.ts`, `symbol_layout.ts`) |
| `pkg/view/symbols/boxes.blood`, `pkg/view/helps.blood` | The lines that help to find mistakes (`collision_feature.ts`, `collision_index.ts`, `symbol_bucket.ts`, `collision_box.vertex.glsl`, `draw_collision_debug.ts`) |
| `pkg/view/buildings.blood`, `pkg/view/query/building_hit.blood` | Buildings with a pattern, and finding buildings |
| `pkg/geojson/round.blood`, `pkg/fill/buildings.blood`, `pkg/fill/building_grid.blood` | Rounded corners of areas and buildings, wall normals at rounded corners, the 8192 tile grid, and buildings cut along it on the globe (`round_polygon_corners.ts`, `fill_bucket_builder.ts`, `fill_extrusion_bucket_builder.ts`, `extent.ts`, `subdivision.ts`) |
| `pkg/graphics/buildings.blood`, `pkg/view/buildings.blood` | Ambient light and wall ambient occlusion of buildings, and buildings bent and lit on the globe (`fill_extrusion.vertex.glsl`, `fill_extrusion.fragment.glsl`, `fill_extrusion_pattern.vertex.glsl`, `fill_extrusion_pattern.fragment.glsl`, `fill_extrusion_program.ts`, `light.ts`, `draw_fill_extrusion.ts`) |
| `pkg/view/query/query.blood`, `pkg/style/setting.blood` | Which paint and layout values a query answer reports, and the order of flat and 3D features (`feature_index.ts`, `style.ts`) |
| `pkg/view/placed.blood` | When a picture bends instead of tilts |
| `pkg/geojson/update.blood` | The order of changes (`geojson_source_diff.ts`) |
| `pkg/camera/eye.blood`, `pkg/gesture/glide.blood`, `web/moves.js` | A camera from two places, and how a drag glides on (`mercator_camera_solver.ts`, `map.ts`, `drag_pan.ts`, `handler_inertia.ts`) |
| `pkg/camera/`, `pkg/view/symbols/projected.blood`, `pkg/graphics/sky.blood` | Rolling the camera, and looking above the horizon (`mercator_camera_math.ts`, `symbol/projection.ts`, `sky.fragment.glsl`) |
| `pkg/graphics/calls/custom.blood`, `pkg/view/raster.blood` | Custom layers, and sharp photos (`draw_custom.ts`, `terrain.fragment.glsl`) |
| `pkg/camera/globe/`, `pkg/view/globe/` | The globe's camera, coverage, tile-relative matrices and subdivision meshes (`vertical_perspective_camera_math.ts`, `globe_camera_math.ts`, `globe_utils.ts`, `vertical_perspective_projection.ts`, `covering_tiles.ts`, `create_tile_mesh.ts`, `light.ts`) |
| `pkg/graphics/globe.blood`, `pkg/view/globe/sky.blood`, `pkg/view/globe/depth.blood`, `pkg/graphics/sky.blood`, `pkg/graphics/atmosphere.blood` | Bending tiles onto the sphere, hiding its far side and what is behind its ground, and the sky, atmosphere and fog around it (`_projection_globe.vertex.glsl`, `globe_utils.ts`, `sky.fragment.glsl`, `sky.vertex.glsl`, `atmosphere.fragment.glsl`, `atmosphere.vertex.glsl`, `fog.fragment.glsl`, `fog.vertex.glsl`, `depth.vertex.glsl`, `sky_program.ts`, `fog_program.ts`, `draw_sky.ts`, `draw_fog.ts`, `draw_depth.ts`) |
| `pkg/circle/circle.blood`, `pkg/source/source.blood` | Heatmap kernels cut into a grid on the globe (`heatmap_bucket.ts`, `circle_bucket_builder.ts`, `heatmap.vertex.glsl`, `heatmap.fragment.glsl`) |

From others:

| Ours | What it follows |
| --- | --- |
| `pkg/geojson/clusters.blood` | [Supercluster](https://github.com/mapbox/supercluster) |
| `pkg/letters/drawn.blood` | [TinySDF](https://github.com/mapbox/tiny-sdf), and Felzenszwalb and Huttenlocher, [Distance Transforms of Sampled Functions](https://www.theoryofcomputing.org/articles/v008a019/) |
| `pkg/view/placed.blood` | Paul S. Heckbert, [Fundamentals of Texture Mapping and Image Warping](https://www.cs.cmu.edu/~ph/texfund/texfund.pdf) |
| `pkg/graphics/layers.blood` | [Compositing and Blending Level 1](https://www.w3.org/TR/compositing-1/) |
| `pkg/graphics/atmosphere.blood` | [glsl-atmosphere](https://github.com/wwwtyro/glsl-atmosphere), Unlicense |
| `pkg/color/names.blood`, `pkg/color/spaces.blood` | [CSS Color Level 4](https://www.w3.org/TR/css-color-4/#named-colors), and Björn Ottosson's [description of Oklab](https://bottosson.github.io/posts/oklab/) |
| `pkg/mlt/` | [MapLibre Tile specification](https://github.com/maplibre/maplibre-tile-spec), [CC0-1.0](https://github.com/maplibre/maplibre-tile-spec/blob/main/LICENSE) |
