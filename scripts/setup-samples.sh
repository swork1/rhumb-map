#!/usr/bin/env bash
# Downloads the sample maps of Rhumb Tile that the tests draw into .cache/samples. Safe to run again.
# Usage: scripts/setup-samples.sh
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
. scripts/pins.sh

dir=.cache/samples/$RHUMB_TILE_COMMIT
if [ -d "$dir" ]; then exit 0; fi
mkdir -p .cache/samples
tmp=$(mktemp -d .cache/tmp.XXXXXX)
trap 'rm -rf "$tmp"' EXIT
echo "Downloading the sample maps"
for line in "${SAMPLES_SHA256[@]}"; do
  curl -fsSL --retry 3 -o "$tmp/${line##* }" "https://raw.githubusercontent.com/swork1/rhumb-tile/$RHUMB_TILE_COMMIT/samples/${line##* }"
done
printf '%s\n' "${SAMPLES_SHA256[@]}" | (cd "$tmp" && sha256sum -c --quiet) || { echo "setup-samples: a sample does not match the pinned SHA-256." >&2; exit 1; }
mkdir "$tmp/streets"
case "$(uname -s)" in
  # Git Bash can lack unzip, but tar in Windows reads zip files.
  MINGW*) "$(cygpath -S)/tar.exe" -xf "$(cygpath -w "$tmp/streets-mvt.zip")" -C "$(cygpath -w "$tmp/streets")" ;;
  *) unzip -q "$tmp/streets-mvt.zip" -d "$tmp/streets" ;;
esac
rm "$tmp/streets-mvt.zip"
mv "$tmp" "$dir"
