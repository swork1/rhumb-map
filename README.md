<img src="assets/icon.svg" width="96" alt="Rhumb icon: four map tiles around a compass needle pointing north">

# Rhumb Map

Draws maps on a web page that people can drag, zoom, turn and tilt. It takes a [map style](https://maplibre.org/maplibre-style-spec/) and gets its data from vector tiles, picture tiles, GeoJSON or [Rhumb Tile](https://github.com/swork1/rhumb-tile) files.

> **Early.** It is not on npm yet, and things still change.

<table>
  <tr>
    <td align="center" valign="top" width="33%"><a href="https://github.com/swork1/rhumb-tile"><img src="https://raw.githubusercontent.com/swork1/rhumb-tile/main/assets/icon.svg" width="44" alt=""><br><b>Rhumb Tile</b></a><br>The map file format</td>
    <td align="center" valign="top" width="33%"><a href="https://github.com/swork1/rhumb-tiler"><img src="https://raw.githubusercontent.com/swork1/rhumb-tiler/main/assets/icon.svg" width="44" alt=""><br><b>Rhumb Tiler</b></a><br>Turns map data into tiles</td>
    <td align="center" valign="top" width="33%"><a href="https://github.com/swork1/rhumb-map"><img src="https://raw.githubusercontent.com/swork1/rhumb-map/main/assets/icon.svg" width="44" alt=""><br><b>Rhumb Map</b></a><br>Draws the map</td>
  </tr>
</table>

## Putting it on a page

This makes a file that npm can install, `.cache/package/rhumb-map-0.1.0.tgz`:

```sh
scripts/setup-blood.sh && scripts/build-wasm.sh && scripts/package.sh
```

Then, in the code of your page:

```js
import { Map } from "rhumb-map";
import "rhumb-map/rhumb-map.css";

const map = new Map({ container: "map", style: "https://example.com/style.json", center: [0, 0], zoom: 2 });
```

The package has TypeScript types.

## Working on it

```sh
scripts/check.sh  # runs every check. The first time, it downloads the compiler
scripts/try.sh    # shows maps in your browser, also on a phone in the same Wi-Fi
```

You need an x86-64 computer with [Node.js](https://nodejs.org/) 20 or newer, Chrome, Edge or Chromium, and:

| System | What else | Where to run it |
| --- | --- | --- |
| Linux | Git, glibc 2.27 or newer, `gcc` or `libc6-dev`, and Clang 16 or newer with lld. On Debian and Ubuntu, the script gets Clang and lld by itself. | Any terminal |
| Windows | [Git](https://git-scm.com/downloads/win), [LLVM](https://github.com/llvm/llvm-project/releases)'s Clang 16 or newer with lld, and the [Visual Studio C++ tools](https://visualstudio.microsoft.com/visual-cpp-build-tools/) with a Windows SDK. | Git Bash, which comes with Git |

The [Blood](https://blood-lang.org/) compiler calls its Windows version experimental.

## Contributing

Bug reports and ideas are welcome in [issues](https://github.com/swork1/rhumb-map/issues). Pull requests are limited to the maintainer. For a security problem, see [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE)
