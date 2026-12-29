#!/usr/bin/env bash
# Everything to run before finishing a change: guardrails, Blood's checks, lints and tests, and the library in a browser.
# These parts run at the same time. Their output comes in order.
# Usage: scripts/check.sh
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
command -v node >/dev/null || { echo "check: Node.js is missing. It runs the tests in web/." >&2; exit 1; }
scripts/setup-blood.sh # Quick when the pinned compiler is there already.

blood() { for step in check lint test; do echo "blood $step" && .cache/bin/blood "$step" || return 1; done; }
# More browsers at once than this only wait for each other, and then some take too long to start.
library() { echo "library" && scripts/setup-samples.sh && scripts/build-wasm.sh && scripts/package.sh && node --test --test-concurrency=4 web/*.test.js; }

out=$(mktemp -d)
trap 'rm -rf "$out"' EXIT
parts=(scripts/guardrails.sh blood library)
pids=()
for i in "${!parts[@]}"; do
  "${parts[$i]}" >"$out/$i" 2>&1 &
  pids+=($!)
done
failed=0
for i in "${!parts[@]}"; do
  wait "${pids[$i]}" || failed=1
  cat "$out/$i"
done
if [ $failed = 1 ]; then echo "check: failed" >&2; exit 1; fi
echo "check: ok"
