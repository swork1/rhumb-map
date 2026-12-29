#!/usr/bin/env bash
# Moves maps in a fixed way with our library and with MapLibre, and tells how long the pictures take on this computer.
# Usage: scripts/speed.sh [TEXT]. With a TEXT, only the maps whose name has it.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
. scripts/pins.sh
scripts/setup-maplibre.sh --with-library
scripts/setup-blood.sh
scripts/build-wasm.sh
node tests/speed/run.js ".cache/maplibre/maplibre-gl-$MAPLIBRE_VERSION" "$@"
