#!/usr/bin/env bash
# Works out the expression tests of MapLibre's style spec, and fails if an answer is not the expected one.
# tools/expressions/waiting.txt lists those that need something we do not have yet. Usage: scripts/expressions.sh
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
. scripts/pins.sh
scripts/setup-maplibre.sh
scripts/setup-blood.sh
mkdir -p .cache/build
.cache/bin/blood build tools/expressions --release --target wasm32-unknown-unknown --emit cdylib -o .cache/build/expressions.wasm
node tools/expressions/run.js .cache/build/expressions.wasm \
  ".cache/maplibre/spec-tests-$MAPLIBRE_SPEC_VERSION/test/integration/expression/tests" tools/expressions/waiting.txt
