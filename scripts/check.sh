#!/usr/bin/env bash
# Everything to run before finishing a change. For now that is the guardrails and installing the compiler.
# Usage: scripts/check.sh
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
scripts/guardrails.sh
scripts/setup-blood.sh # Quick when the pinned compiler is there already.
if [ -z "$(git ls-files -co --exclude-standard '*package.blood')" ]; then
  echo "No code yet, so there is nothing else to check."
  exit 0
fi
echo "There is code now, but this script does not check it yet. Add its checks here." >&2
exit 1
