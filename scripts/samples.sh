#!/usr/bin/env bash
# Draws sample maps with our library and with MapLibre, and fails if they do not look the same.
# .cache/samples/report.html shows the pictures. Usage: scripts/samples.sh [TEXT]
# With a TEXT, only the pictures whose name has it.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
. scripts/pins.sh
scripts/setup-samples.sh
scripts/setup-maplibre.sh --with-library
scripts/setup-blood.sh
scripts/build-wasm.sh
node tests/samples/run.js ".cache/samples/$RHUMB_TILE_COMMIT" ".cache/maplibre/pixelmatch-$PIXELMATCH_VERSION" \
  ".cache/maplibre/maplibre-gl-$MAPLIBRE_VERSION" .cache/samples/report.html "$@"
