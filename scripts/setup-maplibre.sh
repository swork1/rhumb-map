#!/usr/bin/env bash
# Downloads what the tests compare against: MapLibre's render and query tests, the program it compares pictures with, and the tests of
# expressions from its style spec.
# They stay in .cache/maplibre, about 250 MB. Safe to run again. Usage: scripts/setup-maplibre.sh [--with-library]
#   --with-library  also downloads MapLibre itself, with its source, to compare with and to read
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
  curl -fsSL --retry 6 -o "$tmp/$1.tgz" "https://registry.npmjs.org/$1/-/$1-$2.tgz"
  echo "$3  $tmp/$1.tgz" | sha256sum -c --quiet || { echo "setup-maplibre: $1 does not match the pinned SHA-256." >&2; exit 1; }
  mkdir "$tmp/$1"
  tar xzf "$tmp/$1.tgz" -C "$tmp/$1"
  mv "$tmp/$1/package" "$home"
}
package pixelmatch "$PIXELMATCH_VERSION" "$PIXELMATCH_SHA256"
if [ "${1:-}" = --with-library ]; then package maplibre-gl "$MAPLIBRE_VERSION" "$MAPLIBRE_SHA256"; fi

# Gets some folders of a pinned commit, without the history.
folders() { # home, repository, commit, folders
  if [ -d "$1" ]; then return; fi
  echo "Downloading the tests of $2"
  local clone=$tmp/$(basename "$1")
  git init -q "$clone"
  git() { command git -C "$clone" "$@"; }
  git remote add origin "https://github.com/maplibre/$2.git"
  git config remote.origin.promisor true
  git config remote.origin.partialclonefilter blob:none
  git config core.autocrlf false
  git config gc.auto 0
  git sparse-checkout set --no-cone --stdin <<<"$4"
  git fetch -q --depth 1 --filter=blob:none origin "$3"
  git checkout -q --detach "$3"
  unset -f git
  rm -rf "$clone/.git" # Another 100 MB that nothing needs.
  mv "$clone" "$1"
}
folders "$dir/tests-$MAPLIBRE_VERSION" maplibre-gl-js "$MAPLIBRE_COMMIT" '/test/integration/render/tests/
/test/integration/assets/
/LICENSE.txt'
folders "$dir/query-tests-$MAPLIBRE_VERSION" maplibre-gl-js "$MAPLIBRE_COMMIT" '/test/integration/query/tests/
/LICENSE.txt'
folders "$dir/spec-tests-$MAPLIBRE_SPEC_VERSION" maplibre-style-spec "$MAPLIBRE_SPEC_COMMIT" '/test/integration/expression/tests/
/LICENSE.txt'

# The picture tests with font-faces name the files of these @fontsource packages. The test page asks for them under assets/fonts.
fonts=$dir/tests-$MAPLIBRE_VERSION/test/integration/assets/fonts
for entry in "${FONTSOURCE[@]}"; do
  read -r name version hash <<<"$entry"
  home=$dir/fontsource-$name-$version
  if [ ! -d "$home" ]; then
    echo "Downloading @fontsource/$name $version"
    curl -fsSL --retry 6 -o "$tmp/$name.tgz" "https://registry.npmjs.org/@fontsource/$name/-/$name-$version.tgz"
    echo "$hash  $tmp/$name.tgz" | sha256sum -c --quiet || { echo "setup-maplibre: @fontsource/$name does not match the pinned SHA-256." >&2; exit 1; }
    mkdir "$tmp/$name"
    tar xzf "$tmp/$name.tgz" -C "$tmp/$name"
    mv "$tmp/$name/package" "$home"
  fi
  if [ ! -d "$fonts/$name/files" ]; then
    mkdir -p "$fonts/$name"
    cp -R "$home/files" "$fonts/$name/files"
    cp "$home/LICENSE" "$fonts/$name/LICENSE"
  fi
done
