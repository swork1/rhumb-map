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

- **If Blood can do it, it goes in Blood.** That is reading files and styles, the camera, what is visible, which files to get, triangles, labels, and what is under a finger.
- **JavaScript does only what a browser cannot do without it:** start the WebAssembly, listen to touch and mouse, download what Blood asks for, hand finished shapes to WebGL, offer the public functions, and make the page elements of buttons and popups. The guardrails limit its size. Shaders are the only other language, and `pkg/graphics/` has their text.
- A package may use others in `pkg/`, but never in a circle, and never `wasm/`.
- Packages declare `caps: []`, so the compiler stops them from touching files or the network. Work out what is needed, and let `web/` get it.
- All maps on a page share one copy of the WebAssembly: browsers run out of room after about a hundred copies. JavaScript holds a number that stands for the map in there, and gives it back when the map is removed.
- Only the shapes of vector tiles from a server are made in another thread, with a WebAssembly of its own. It remembers nothing: a job has the whole tile in it. `web/uploads.js` sends what it made to the graphics card in parts, and only then the map hears of it. If the browser starts no thread, the map makes them itself, a little in each picture.
- Blood decides what is drawn and in which order, as a list of steps. `pkg/graphics/calls/` turns those into a few plain calls for the graphics card, and JavaScript only does what they say. The browser downloads what the news after each drawing asks for, and then draws again.
- What a style asks for is drawn right, or it is left out and named in a warning. It is never drawn wrong without a word.
- `wasm/` turns bytes and numbers into calls to the packages. It makes no decisions.

## Where does it go?

| Adding... | Put it in |
| --- | --- |
| Colors, and how CSS writes them | `pkg/color/` |
| Reading a style, changing it while the map runs, and saying what it needs that cannot be drawn yet | `pkg/style/` |
| Reading expressions, and working them out for a zoom and a feature | `pkg/expression/` |
| Where a map looks, how it goes from one place to another, and which tiles that shows | `pkg/camera/` |
| Putting things in order, in one place so that the download stays small | `pkg/sorting/` |
| What fingers, the mouse and the wheel mean: drags, throws, zooms, turns, tilts and taps | `pkg/gesture/` |
| Getting tiles out of a map file, a vector tile server, or GeoJSON, and which parts of a file to download. The readers themselves are in Rhumb Tile and Rhumb Tiler | `pkg/source/` |
| Tile addresses, TileJSON metadata, and which tiles cover a view | `pkg/tiles/` |
| Heights of the ground, from the colors of a picture | `pkg/heights/` |
| Reading GeoJSON, and cutting it into tiles. What cuts areas into triangles is in Rhumb Tile | `pkg/geojson/` |
| Turning areas into triangles and edges for the graphics card, or into buildings with walls and a roof | `pkg/fill/` |
| Turning lines into triangles, with their ends and turns | `pkg/line/` |
| Turning points into squares for circles and heat maps | `pkg/circle/` |
| Letters: the files of a style, those drawn with the fonts of the device, and which of the two it is | `pkg/letters/` |
| Where the icons and words of a feature go, breaking words into lines, and turning both into squares | `pkg/symbol/` |
| The programs of the graphics card, in GLSL, and what it is told for each step of a drawing | `pkg/graphics/` |
| Room for many small pictures in one large one, for icons and for letters | `pkg/shelves/` |
| The images for icons and patterns: their names, sizes and sheets, and where each lies in the one picture that the graphics card has. The page keeps the pixels, in `web/pictures.js` | `pkg/images/` |
| How far a feature is from a point or a box | `pkg/hit/` |
| Turning areas, buildings, lines and circles of a tile into shapes, also in another thread. `web/workshop.js` starts that | `pkg/workshop/` |
| What a map remembers, how it moves, and what to draw next. Which features are in a place is in `query.blood`, which words and icons show in `symbols/`, the shade and colors of hills in `hills/`, and how the map lies over hills in `ground/` | `pkg/view/` |
| A function that JavaScript calls | `wasm/exports.blood`, its name in `wasm/package.blood`, and the other side in `web/engine.js` |
| Something only a browser can do | `web/`, with its test beside it as `<name>.test.js`. A test that needs a real browser gets one from `tests/browser/` |
| What a page can call, and what it hears | Also in the types beside it, `web/*.d.ts`. `web/types.test.js` compares them with the real ones |
| How a marker, a popup or a control looks | `web/rhumb-map.css`. Pages change these names in their own styles, so keep them |
| A new way to draw | A step in `pkg/graphics/calls/steps.blood`, the calls for it beside that, its program in `pkg/graphics/`, and what adds the step in `pkg/view/`. `web/drawing.js` stays as it is |
| A picture of one of our sample maps, compared with MapLibre's | `tests/samples/run.js` |
| A map whose speed is measured beside MapLibre's | `tests/speed/turn.js` |
| A render or query test from MapLibre | Nothing: `scripts/compat.sh` runs them all. One that we differ from on purpose goes in `tests/compat/different.txt`, with the reason |
| The answers of the expression tests in MapLibre's style spec | Nothing: `scripts/expressions.sh` checks them all. What we do not get right yet is in `tools/expressions/waiting.txt` |
| A repository check | `scripts/guardrails.sh`, with a case in `scripts/guardrails_test.sh` |

## Adding a package

1. Give it one job you can state in a sentence. If the sentence needs "and", make two packages.
2. Create `package.blood` with `caps: []`, one file for its public functions, and a test file. A package inside another also needs its own entry in `workspace.blood`: `pkg/*` misses it, and `blood check` then skips it without a warning.
3. Add a row above.
