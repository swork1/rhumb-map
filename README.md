<img src="assets/icon.svg" width="96" alt="Rhumb icon: four map tiles around a compass needle pointing north">

# Rhumb Map

Draw vector maps on your website, with a map server you can run yourself.

> **Just started.** It draws the background, areas, lines, circles, icons and words of a style, from map files in the [Rhumb Tile](https://github.com/swork1/rhumb-tile) format. You can drag it, throw it, and zoom with the wheel, two fingers or a double tap. Two fingers or the right mouse button also turn and tilt it. Filters choose which features a layer shows, and those of words and icons can also ask how far the map is tilted or turned and how far away a place is. Colors, widths and opacities can change with the zoom, and differ from feature to feature. Lines can have dashes, change color along their length, and lie beside their place. Areas can also stand up as buildings, with light on their walls and roofs. Points can add up into a heat map, or join into clusters. Areas, lines and the background can be filled with small images that repeat. All of these can also come from GeoJSON, or from Mapbox Vector Tiles on other servers, including ArcGIS vector tile services. Under them it can draw picture tiles from other servers, such as satellite photos. A single picture, a canvas of the page or a video can lie between four places, such as an old map. The map can lie over hills, with heights from another server. Hills can also be shaded. Words, icons and circles stand on them, and those behind a mountain are hidden. A steep map can have a sky, and fog far away. A page can add, change and remove layers and sources while the map runs, with soft changes of colors and sizes, ask which features are at a point or in a source and how high the ground is, and listen to clicks, the mouse and fingers, also on single layers, and to when data has come. It can show markers, popups, a scale, buttons to zoom, to put north on top again, to fill the screen and to find your location, and the credits of the map. The arrow keys move it, plus and minus zoom, and a box drawn with Shift fills the map. A page can turn off each of these, or leave the wheel and one finger to its own scrolling, give the map words in another language, keep its place in the address of the page, and change the addresses of downloads before they start. It can fly to a place, turn any direction to the top, tilt, or show all of an area, and keep room free at the edges for what the page puts there. It can also stay inside an area. The letters come from the files that a style names, or from the fonts of the device. A text can have images in it, and an icon can grow to go around its words. Icons and words that would touch others are left out, as the style says, and words can go to another side of their place first. They come and go softly. Words can follow the bends of a road, and are never upside down. Chinese, Japanese and Korean letters stand below each other on steep roads, and elsewhere if the style says so. Icons and road signs can lie along lines too.

<table>
  <tr>
    <td align="center" valign="top" width="33%"><a href="https://github.com/swork1/rhumb-tile"><img src="https://raw.githubusercontent.com/swork1/rhumb-tile/main/assets/icon.svg" width="44" alt=""><br><b>Rhumb Tile</b></a><br>The map file format</td>
    <td align="center" valign="top" width="33%"><a href="https://github.com/swork1/rhumb-tiler"><img src="https://raw.githubusercontent.com/swork1/rhumb-tiler/main/assets/icon.svg" width="44" alt=""><br><b>Rhumb Tiler</b></a><br>Turns map data into tiles</td>
    <td align="center" valign="top" width="33%"><a href="https://github.com/swork1/rhumb-map"><img src="https://raw.githubusercontent.com/swork1/rhumb-map/main/assets/icon.svg" width="44" alt=""><br><b>Rhumb Map</b></a><br>Will serve and draw the map</td>
  </tr>
</table>

## Putting it on a page

It is not on npm yet. This makes a file that npm can install, `.cache/package/rhumb-map-0.1.0.tgz`:

```sh
scripts/setup-blood.sh && scripts/build-wasm.sh && scripts/package.sh
```

Then, on a page made with a tool such as webpack:

```js
import { Map } from "rhumb-map";
import "rhumb-map/rhumb-map.css";

const map = new Map({ container: "map", style: "https://example.com/style.json", center: [0, 0], zoom: 2 });
```

The package has types, so code editors can suggest the calls and options.

## Working on it

This runs every check. The first time, it downloads the compiler:

```sh
scripts/check.sh
```

This shows small maps in your browser, also on a phone in the same Wi-Fi:

```sh
scripts/try.sh
```

Both work on Linux and on Windows, on an x86-64 computer with [Node.js](https://nodejs.org/) 20 or newer, and Chrome, Edge or Chromium:

| System | What it needs | Where to run it |
| --- | --- | --- |
| Linux | Git, glibc 2.27 or newer, `gcc` or `libc6-dev`, and Clang 16 or newer with lld. On Debian and Ubuntu, the script gets Clang and lld by itself. | Any terminal |
| Windows | [Git](https://git-scm.com/downloads/win), [LLVM](https://github.com/llvm/llvm-project/releases)'s Clang 16 or newer with lld, and the [Visual Studio C++ tools](https://visualstudio.microsoft.com/visual-cpp-build-tools/) with a Windows SDK. | Git Bash, which comes with Git |

The [Blood](https://blood-lang.org/) compiler calls its Windows version experimental.

## Contributing

Bug reports and ideas are welcome in [issues](https://github.com/swork1/rhumb-map/issues). Pull requests are limited to the maintainer. For a security problem, see [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE)
