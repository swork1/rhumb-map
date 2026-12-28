#!/usr/bin/env bash
# Draws MapLibre's render tests with our library, and compares the pictures with MapLibre's. Its query tests ask which features are
# in a place: their names start with "query/", and the answers are compared.
#
# Usage: scripts/compat.sh [--update | --report | --upstream] [TEXT...]
#   (nothing)   every test listed in tests/compat/passing.txt must still pass
#   --update    run all tests and add the new passes to that list
#   --report    run all tests, but fail only if a listed one does. On GitHub, the run page shows the counts
#   --upstream  run all tests with MapLibre itself, to check this script
#   TEXT        run only the tests whose name contains TEXT, listed or not
#
# A test passes only if the picture or the answer is as close as MapLibre asks of itself, and nothing in it was left out or went
# wrong. So a test that happens to look right without a missing layer does not count.
# The tests in tests/compat/different.txt differ from MapLibre on purpose. They must still run without trouble.
# .cache/compat/report.html shows the pictures of the first 100 tests that ran without trouble but look different.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
. scripts/pins.sh

list=tests/compat/passing.txt
chosen=tests/compat/different.txt
out=.cache/compat

mode=listed
case "${1:-}" in
  --update) mode=update; shift ;;
  --report) mode=report; shift ;;
  --upstream) mode=upstream; shift ;;
  -*) sed -n '4,9s/^# \{0,1\}//p' "$0"; exit 2 ;;
esac
if [ "$mode" = listed ] && [ $# -gt 0 ]; then mode=named; fi

export LC_ALL=C
names_in() { { grep -v '^#' "$1" || true; } | sed 's/ .*//' | sort -u; }
count() { grep -c . <<<"$1" || true; }

# The list only grows, so a passing test cannot quietly break. The maintainer agreed to move these to the tests that differ on purpose.
# Take them out of here once that is on main.
agreed=$(comm -12 <(printf '%s\n' terrain/field-of-view terrain/low-zoom terrain/symbol) <(names_in "$chosen"))
if git cat-file -e "origin/main:$list" 2>/dev/null; then
  gone=$(comm -23 <(git show "origin/main:$list" | names_in /dev/stdin) <(names_in "$list") | comm -23 - <(printf '%s\n' "$agreed"))
  if [ -n "$gone" ]; then printf 'compat: these tests may not leave %s:\n%s\n' "$list" "$gone"; exit 1; fi
fi
both=$(comm -12 <(names_in "$list") <(names_in "$chosen"))
if [ -n "$both" ]; then printf 'compat: these tests are on both lists, so take them out of %s:\n%s\n' "$chosen" "$both"; exit 1; fi

# --- Run ---------------------------------------------------------------------
if [ "$mode" = upstream ]; then
  scripts/setup-maplibre.sh --with-library
else
  scripts/setup-maplibre.sh
  scripts/setup-blood.sh
  scripts/build-wasm.sh
fi
mkdir -p "$out"
tests=.cache/maplibre/tests-$MAPLIBRE_VERSION/test/integration
queries=.cache/maplibre/query-tests-$MAPLIBRE_VERSION/test/integration/query/tests
tests_in() { (cd "$1" && find . -name style.json | sed "s|^\./|$2|; s|/style\.json$||"); }
all=$({ tests_in "$tests/render/tests" ""; tests_in "$queries" query/; } | sort)
if [ "$mode" = listed ]; then names=$(cat "$list" "$chosen" | names_in /dev/stdin); else names=$all; fi
if [ $# -gt 0 ]; then names=$(grep -F "$(printf '%s\n' "$@")" <<<"$names") || { echo "compat: no test matches"; exit 2; }; fi
if [ "$mode" = upstream ]; then library=.cache/maplibre/maplibre-gl-$MAPLIBRE_VERSION; else library=web; fi
node tests/compat/run.js "$tests" "$queries" ".cache/maplibre/pixelmatch-$PIXELMATCH_VERSION" "$library" "$out/report.html" <<<"$names" >"$out/results.txt"

# --- Report ------------------------------------------------------------------
# Each line is a result, a test, and why. A test that went missing on the way counts as broken.
only() { awk -v want="$1" '$1 == want { print $2 }' "$out/results.txt" | sort; }
passed=$(only pass)
looks=$(only differs)
missing=$(only missing)
wrong=$(only error)
echo "compat: $(count "$passed") passed, $(count "$looks") look different, $(count "$missing") need something we do not have, $(count "$wrong") went wrong"
if [ "$mode" = upstream ] || [ "$mode" = named ]; then grep -v '^pass' "$out/results.txt" | head -50 || true; fi

good=$(printf '%s\n%s\n' "$passed" "$(comm -12 <(names_in "$chosen") <(echo "$looks"))" | sort)
broken=$(comm -23 <(comm -12 <(cat "$list" "$chosen" | names_in /dev/stdin) <(sort <<<"$names")) <(echo "$good"))
# Those on the other list may match here and not on another computer.
luck=$(comm -12 <(names_in "$chosen") <(echo "$passed"))
new=$(comm -13 <(cat "$list" "$chosen" | names_in /dev/stdin) <(echo "$passed") | grep . || true)

# What most of the other tests wait for, so that it is clear what to make next.
wanted() { sed -n 's/^missing [^ ]* //p' "$out/results.txt" | sed 's/^layer "[^"]*": //' | sort | uniq -c | sort -rn | head -"$1"; }
name_some() { head -10 <<<"$1" | sed 's/.*/- `&`/'; if [ "$(count "$1")" -gt 10 ]; then echo "- and $(($(count "$1") - 10)) more"; fi; echo; }
summarize() {
  printf '## Pictures compared with MapLibre\n\n| Tests | Count |\n| --- | ---: |\n| Passed | %s |\n' "$(count "$passed")"
  printf '| Look different | %s |\n| Need something we do not have | %s |\n' "$(count "$looks")" "$(count "$missing")"
  printf '| Went wrong | %s |\n| **Total** | **%s** |\n\n' "$(count "$wrong")" "$(count "$names")"
  printf 'Listed tests that no longer pass: %s\n\n' "$(count "$broken")"
  if [ -n "$broken" ]; then name_some "$broken"; fi
  printf 'Passing tests that are not listed yet: %s\n\n' "$(count "$new")"
  if [ -n "$new" ]; then name_some "$new"; fi
  printf 'What is missing first in most tests:\n\n```text\n%s\n```\n' "$(wanted 20)"
}

case $mode in
  update)
    { grep '^#' "$list" || true; printf '%s\n%s\n' "$(names_in "$list")" "$new" | grep . | sort -u; } >"$out/list" || true
    cp "$out/list" "$list"
    echo "compat: $(count "$new") new passes listed"
    if [ -n "$luck" ]; then printf 'compat: these match here, though %s says that they may not:\n%s\n' "$chosen" "$luck"; fi
    ;;
  report)
    echo "compat: $(count "$new") passing tests are not listed yet"
    if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then summarize >>"$GITHUB_STEP_SUMMARY"; else wanted 10; fi
    ;;
esac
if [ "$mode" != upstream ] && [ -n "$broken" ]; then printf 'compat: these listed tests no longer pass:\n%s\n' "$broken"; exit 1; fi
