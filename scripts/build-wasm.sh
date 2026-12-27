#!/usr/bin/env bash
# Builds the WebAssembly as web/rhumb-map.wasm. Needs scripts/setup-blood.sh first.
# Usage: scripts/build-wasm.sh
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
# The compiler leaves temporary files next to what it builds, and the guardrails can run at the same time.
mkdir -p .cache/build
.cache/bin/blood build wasm --release --target wasm32-unknown-unknown --emit cdylib -o .cache/build/rhumb-map.wasm
cp .cache/build/rhumb-map.wasm web/
