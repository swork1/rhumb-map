#!/usr/bin/env bash
# Builds the WebAssembly as .cache/rhumb-map.wasm. Needs scripts/setup-blood.sh first.
# Usage: scripts/build-wasm.sh
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
.cache/bin/blood build wasm --release --target wasm32-unknown-unknown --emit cdylib -o .cache/rhumb-map.wasm
