#!/usr/bin/env bash
# Packs the library as a file that npm can install: .cache/package/rhumb-map-<version>.tgz. It does not publish anything.
# Needs scripts/build-wasm.sh first.
# Usage: scripts/package.sh
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
[ -f web/rhumb-map.wasm ] || { echo "package: run scripts/build-wasm.sh first" >&2; exit 1; }
out=.cache/package
rm -rf "$out"
mkdir -p "$out/rhumb-map"
for file in web/*.js; do
  case $file in *.test.js) ;; *) cp "$file" "$out/rhumb-map/" ;; esac
done
cp web/*.d.ts web/package.json web/rhumb-map.css web/rhumb-map.wasm README.md LICENSE THIRD-PARTY-NOTICES.md "$out/rhumb-map/"

# Tools that bundle pages copy the file of the other thread as it is, without what it imports. So here it is one file.
thread=web/workshop_thread.js
if [ "$(grep '^import' "$thread")" != 'import { Memory } from "./memory.js";' ] || grep -q '^import' web/memory.js; then
  echo "package: $thread must import only memory.js, and that nothing" >&2
  exit 1
fi
{ sed 's/^export //' web/memory.js && grep -v '^import' "$thread"; } >"$out/rhumb-map/workshop_thread.js"

(cd "$out" && npm pack ./rhumb-map --silent --offline)
