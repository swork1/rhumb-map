# Third-party notices

Nothing in this repository was made by others. Its tests download these, and compare our pictures with theirs:

| What | License | Used for |
| --- | --- | --- |
| [MapLibre GL JS](https://github.com/maplibre/maplibre-gl-js) | [BSD-3-Clause and others](https://github.com/maplibre/maplibre-gl-js/blob/main/LICENSE.txt) | Its render tests, and the library itself to draw our sample maps for comparison and to check our test script |
| [pixelmatch](https://github.com/mapbox/pixelmatch) | [ISC](https://github.com/mapbox/pixelmatch/blob/main/LICENSE) | Comparing two pictures |

The `streets` sample map that the tests download from [Rhumb Tile](https://github.com/swork1/rhumb-tile) is © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), under the [Open Database License](https://opendatacommons.org/licenses/odbl/).

How `web/drawing.js` softens edges and circles, and where `pkg/line/line.blood` changes from one kind of turn to another, and how both draw dashes, follow what MapLibre GL JS does, so that the pictures match. No code was copied.

The list of color names in `pkg/color/names.blood` comes from [CSS Color Level 4](https://www.w3.org/TR/css-color-4/#named-colors). The numbers in `pkg/color/spaces.blood` come from there too, and from Björn Ottosson's [description of Oklab](https://bottosson.github.io/posts/oklab/).
