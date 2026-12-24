#!/usr/bin/env bash
# Everything to run before finishing a change. For now that is the guardrails.
# Usage: scripts/check.sh
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
scripts/guardrails.sh
if [ -z "$(git ls-files -co --exclude-standard '*package.blood')" ]; then
  echo "No code yet, so there is nothing else to check."
  exit 0
fi
echo "There is code now, but this script does not check it yet. Add the compiler and its checks here." >&2
exit 1
