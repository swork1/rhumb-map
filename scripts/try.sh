#!/usr/bin/env bash
# Shows sample maps on a page that you can move and zoom, also from a phone in the same Wi-Fi. Usage: scripts/try.sh [PORT]
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
. scripts/pins.sh
scripts/setup-blood.sh
scripts/setup-samples.sh
scripts/build-wasm.sh
exec node tests/try/serve.js ".cache/samples/$RHUMB_TILE_COMMIT" "${1:-8080}"
