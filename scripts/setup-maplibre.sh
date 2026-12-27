#!/usr/bin/env bash
# Downloads what the picture tests compare against: MapLibre's render tests, and the program it compares pictures with.
# They stay in .cache/maplibre, about 250 MB. Safe to run again. Usage: scripts/setup-maplibre.sh [--with-library]
#   --with-library  also downloads MapLibre itself, to check that the tests pass with it
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
. scripts/pins.sh

dir=.cache/maplibre
mkdir -p "$dir"
tmp=$(mktemp -d .cache/tmp.XXXXXX)
trap 'rm -rf "$tmp"' EXIT

# Unpacks a pinned npm package. Nothing in it runs.
package() { # name, version, hash
  local home=$dir/$1-$2
  if [ -d "$home" ]; then return; fi
  echo "Downloading $1 $2"
  curl -fsSL --retry 3 -o "$tmp/$1.tgz" "https://registry.npmjs.org/$1/-/$1-$2.tgz"
  echo "$3  $tmp/$1.tgz" | sha256sum -c --quiet || { echo "setup-maplibre: $1 does not match the pinned SHA-256." >&2; exit 1; }
  mkdir "$tmp/$1"
  tar xzf "$tmp/$1.tgz" -C "$tmp/$1"
  mv "$tmp/$1/package" "$home"
}
package pixelmatch "$PIXELMATCH_VERSION" "$PIXELMATCH_SHA256"
if [ "${1:-}" = --with-library ]; then package maplibre-gl "$MAPLIBRE_VERSION" "$MAPLIBRE_SHA256"; fi

tests=$dir/tests-$MAPLIBRE_VERSION
if [ ! -d "$tests" ]; then
  echo "Downloading the tests of MapLibre $MAPLIBRE_VERSION"
  git init -q "$tmp/tests"
  git() { command git -C "$tmp/tests" "$@"; }
  git remote add origin https://github.com/maplibre/maplibre-gl-js.git
  git config remote.origin.promisor true
  git config remote.origin.partialclonefilter blob:none
  git config core.autocrlf false
  git config gc.auto 0
  git sparse-checkout set --no-cone --stdin <<<'/test/integration/render/tests/
/test/integration/assets/
/LICENSE.txt'
  git fetch -q --depth 1 --filter=blob:none origin "$MAPLIBRE_COMMIT"
  git checkout -q --detach "$MAPLIBRE_COMMIT"
  unset -f git
  rm -rf "$tmp/tests/.git" # Another 100 MB that nothing needs.
  mv "$tmp/tests" "$tests"
fi
