#!/usr/bin/env bash
# Installs the pinned Blood compiler as .cache/bin/blood. Safe to run again. On Windows, run it in Git Bash.
# If a Linux machine has no usable Clang, it unpacks one into .cache/clang, which needs apt but no root.
# Usage: scripts/setup-blood.sh
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
. scripts/pins.sh

ready() { "$cache/bin/blood" --version && "$cache/bin/blood" pkg fetch; } # The packages of package.lock come from git.
die() { echo "setup-blood: $*" >&2; exit 1; }
case "$(uname -sm)" in
  "Linux x86_64") os=linux file=linux-x86_64.tar.gz sha=$BLOOD_SHA256_LINUX exe=blood ;;
  MINGW*" x86_64") os=windows file=windows-x86_64.zip sha=$BLOOD_SHA256_WINDOWS exe=bin/blood.exe ;;
  *) die "Blood $BLOOD_VERSION needs Linux or Windows on x86-64." ;;
esac

cache=$PWD/.cache
mkdir -p "$cache/bin"
tmp=$(mktemp -d "$cache/tmp.XXXXXX")
trap 'rm -rf "$tmp"' EXIT

# --- Compiler ----------------------------------------------------------------
home=$cache/blood-$BLOOD_VERSION-$os # apart, for a clone that both Windows and WSL2 use
if [ ! -x "$home/$exe" ]; then
  file=blood-${BLOOD_VERSION#v}-$file
  echo "Downloading $file"
  curl -fsSL --retry 3 -o "$tmp/$file" "https://github.com/anomalyco/blood/releases/download/$BLOOD_VERSION/$file"
  echo "$sha  $tmp/$file" | sha256sum -c --quiet || die "$file does not match the pinned SHA-256."
  mkdir "$tmp/blood"
  case $file in
    # Git Bash can lack unzip, but tar in Windows reads zip files.
    *.zip) "$(cygpath -S)/tar.exe" -xf "$(cygpath -w "$tmp/$file")" -C "$(cygpath -w "$tmp/blood")" ;;
    *) tar xzf "$tmp/$file" -C "$tmp/blood" ;;
  esac
  rm -rf "$home"
  mv "$tmp/blood" "$home"
fi

# On Windows, Blood finds Clang, lld-link and the Windows SDK by itself.
if [ $os = windows ]; then
  printf '#!/bin/sh\n# Written by scripts/setup-blood.sh\nexec "%s" "$@"\n' "$home/$exe" >"$cache/bin/blood"
  ready
  exit
fi

# --- Clang -------------------------------------------------------------------
# Blood needs Clang 16+ and LLVM's lld. GNU ld fails with "TLS definition mismatches non-TLS reference".
# WebAssembly needs lld under its other name, wasm-ld, which is beside Clang but often not on the PATH.
links() { echo 'int main(void) { return 0; }' | "$@" -fuse-ld=lld -x c - -o "$tmp/a.out" 2>/dev/null; }

write_tool() { # name, library path, command
  printf '#!/bin/sh\n# Written by scripts/setup-blood.sh\n%sexec %s "$@"\n' "${2:+export LD_LIBRARY_PATH=\"$2\"
}" "$3" >"$cache/bin/$1"
  chmod +x "$cache/bin/$1"
}

write_tools() { # library path, clang
  write_tool cc "$1" "\"$2\" -fuse-ld=lld -Wno-unused-command-line-argument"
  write_tool wasm-ld "$1" "\"$("$cache/bin/cc" -print-prog-name=wasm-ld)\""
}

find_clang() {
  local v clang
  for v in 21 20 19 18 17 16; do
    clang=$(command -v "clang-$v" || true)
    if [ -n "$clang" ] && links "$clang" && [ -x "$("$clang" -print-prog-name=wasm-ld)" ]; then write_tools "" "$clang"; return 0; fi
  done
  return 1
}

unpack_clang() {
  local v deb llvm
  command -v apt-get >/dev/null || return 1
  for v in 21 20 19 18 17 16 none; do
    if [ "$v" = none ]; then return 1; fi
    if (cd "$tmp" && apt-get download -q "clang-$v" "lld-$v" "libclang-cpp$v" "libllvm$v" \
      "libclang-common-$v-dev" "libclang-rt-$v-dev") >/dev/null 2>&1; then break; fi
  done
  echo "Unpacking Clang $v into .cache/clang"
  rm -rf "$cache/clang"
  for deb in "$tmp"/*.deb; do dpkg -x "$deb" "$cache/clang"; done
  llvm=$cache/clang/usr/lib/llvm-$v
  write_tools "$cache/clang/usr/lib/x86_64-linux-gnu:$llvm/lib" "$llvm/bin/clang"
}

works() { [ -x "$cache/bin/cc" ] && links "$cache/bin/cc" && "$cache/bin/wasm-ld" --version >/dev/null 2>&1; }

if ! works; then
  find_clang || unpack_clang || die "Clang 16+ with lld is missing. Install both, then run this again."
  works || die "Clang cannot link a program. Is gcc or libc6-dev installed?"
fi

printf '#!/bin/sh\n# Written by scripts/setup-blood.sh\nexport BLOOD_CC="${BLOOD_CC:-%s}" BLOOD_WASM_LD="${BLOOD_WASM_LD:-%s}"\nexec "%s" "$@"\n' \
  "$cache/bin/cc" "$cache/bin/wasm-ld" "$home/blood" >"$cache/bin/blood"
chmod +x "$cache/bin/blood"
ready
