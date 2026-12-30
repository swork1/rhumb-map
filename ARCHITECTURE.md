# Architecture

How the code is laid out, and where new code goes. If you move a boundary, update this file in the same pull request.

## Shape

```text
web/    JavaScript: passes messages between the page and the WebAssembly
  |
wasm/   the functions that JavaScript can call
  |
pkg/*   one job each: all the real work
```

- **If Blood can do it, it goes in Blood.** JavaScript only does what needs the browser: touch and mouse, downloads, WebGL calls, page elements, and the public functions. Shaders are in `pkg/graphics/`.
- **`wasm/` decides nothing.** It turns bytes and numbers into calls to the packages.
- **Packages** may use each other, but never in a circle, and never `wasm/`. They declare `caps: []`, so they cannot touch files or the network: they say what they need, and `web/` gets it.
- **Drawing:** Blood makes a list of steps, `pkg/graphics/calls/` turns them into plain calls, and JavaScript runs those.
- **One WebAssembly for all maps on a page.** Browsers run out of room after about a hundred. JavaScript holds a number for each map, and gives it back when the map is removed.
- **A second thread** only makes the shapes of vector tiles from a server, and remembers nothing. Without a thread, the map makes them itself, a little in each picture.
- **Never draw something wrong without a word.** What we cannot draw right is left out, and named in a warning.

## Where does it go?

| Adding... | Put it in |
| --- | --- |
| Styles: reading, checking and changing them | `pkg/style/` |
| Expressions | `pkg/expression/` |
| Colors | `pkg/color/` |
| Where the map looks, and how it flies there | `pkg/camera/` |
| Drags, throws, zooms, turns and taps | `pkg/gesture/` |
| Tile addresses, TileJSON, and which tiles a view needs | `pkg/tiles/` |
| Getting features out of map files, vector tiles and GeoJSON. The readers of the formats are in Rhumb Tile and Rhumb Tiler | `pkg/source/` |
| Reading MapLibre Tile (MLT) v1 vector tiles | `pkg/mlt/` |
| Cutting GeoJSON into tiles | `pkg/geojson/` |
| Ground heights | `pkg/heights/` |
| Triangles for areas and buildings | `pkg/fill/` |
| Triangles for lines | `pkg/line/` |
| Squares for circles and heat maps | `pkg/circle/` |
| Where icons and words go | `pkg/symbol/` |
| Letters, from files or from the device | `pkg/letters/` |
| Images for icons and patterns | `pkg/images/` |
| Packing small pictures into a large one | `pkg/shelves/` |
| Sorting | `pkg/sorting/` |
| How far a feature is from a point or a box | `pkg/hit/` |
| Making the shapes of a tile, also in the second thread | `pkg/workshop/` |
| What a map remembers, and what to draw next | `pkg/view/` |
| A new way to draw | A step in `pkg/graphics/calls/steps.blood`, its calls beside that, its shader in `pkg/graphics/`, and what adds the step in `pkg/view/`. `web/drawing.js` stays as it is |
| A function that JavaScript calls | `wasm/exports.blood`, its name in `wasm/package.blood`, and `web/engine.js` |
| Something only a browser can do | `web/`, with `<name>.test.js` beside it |
| Something a page can call or hear | Also its types, in `web/*.d.ts` |
| How a marker, popup or control looks | `web/rhumb-map.css`. Pages change these class names in their own styles, so keep them |
| A sample map to compare | `tests/samples/run.js` |
| A map to measure speed with | `tests/speed/turn.js` |
| A repository check | `scripts/guardrails.sh`, with a case in `scripts/guardrails_test.sh` |

MapLibre's own tests need nothing: the scripts run them all. A picture that differs on purpose goes in `tests/compat/different.txt`, with the reason. Expressions that are not right yet are in `tools/expressions/waiting.txt`.

## Adding a package

1. Give it one job you can state in a sentence. If the sentence needs "and", make two packages.
2. Create `package.blood` with `caps: []`, one file for its public functions, and a test file. A package inside another also needs its own entry in `workspace.blood`: `pkg/*` misses it, and `blood check` then skips it without a warning.
3. Add a row above.
