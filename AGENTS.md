# Rhumb Map

Draws vector maps on the web. Language: [Blood](https://blood-lang.org/). Agree on a plan with the maintainer before adding an app or a package.

## Route

Read only what the task needs.

- **Where code goes:** [ARCHITECTURE.md](ARCHITECTURE.md).
- **The map file:** [SPEC.md in Rhumb Tile](https://github.com/swork1/rhumb-tile/blob/main/SPEC.md). Section 13 says what a server answers.
- **Writing Blood:** the [Blood skill](https://github.com/anomalyco/blood/blob/v0.0.24/skills/blood/SKILL.md), [style guide](https://github.com/anomalyco/blood/blob/v0.0.24/docs/style.md), and [compiler errors and fixes](https://github.com/anomalyco/blood/blob/v0.0.24/skills/blood/references/traps.md). Offline: `blood guide`.
- **Commands:** `scripts/setup-blood.sh` installs the compiler as `.cache/bin/blood`, and the packages in `package.lock`. `blood pkg lock` writes that file. `scripts/check.sh` runs every check. `scripts/build-wasm.sh` builds the WebAssembly, and `scripts/package.sh` packs the library for npm. `scripts/try.sh` serves a page to try the map on. Its **Speed** button shows what each picture spends its time on.
- **Picture tests:** `scripts/compat.sh` draws MapLibre's render tests and compares the pictures, and asks its query tests. The top of the script lists its options. `.cache/compat/report.html` shows what differs. `scripts/samples.sh` draws our sample maps with both libraries.
- **Speed:** `scripts/speed.sh` moves maps in a fixed way with both libraries, and tells how long the pictures take. A new kind of layer gets a map in `tests/speed/turn.js`.
- **Expression tests:** `scripts/expressions.sh` works out those of MapLibre's style spec, and compares the answers.
- **Finding code:** `blood map` and `blood show`. Do not write file or function lists into docs.
- **Merging:** [pull-requests.yml](.github/workflows/pull-requests.yml).

## Pins

`scripts/pins.sh` holds the exact versions and hashes. Change them only there, in their own pull request.

- **Compiler:** Blood 0.0.24, on Linux or Windows, x86-64. Blood calls its Windows version experimental.
  - **Linux:** glibc 2.27+. If there is no Clang 16+ with lld, the setup script unpacks one with apt.
  - **Both:** Node.js 20+ and Chrome, Edge or Chromium, for the tests in `web/`.
  - **Windows:** Git, LLVM's Clang with lld, and the Visual Studio C++ tools with a Windows SDK. Run the scripts in Git Bash.

- **Sample maps of Rhumb Tile:** `scripts/setup-samples.sh` downloads them into `.cache/samples`. Never commit them: some are OpenStreetMap data.
- **MapLibre's render and query tests, the expression tests of its style spec, and pixelmatch:** `scripts/setup-maplibre.sh` downloads them and the fonts of its tests into `.cache/maplibre`, and with `--with-library` MapLibre itself. Never commit or publish them.

## Size and shape

`scripts/guardrails.sh` enforces these. There is no exceptions list: split the code instead of raising a limit.

| What | Warns above | Fails above |
| --- | --- | --- |
| Source file | 500 lines | 800 lines |
| Test file | 1,000 lines | 1,500 lines |
| All JavaScript together, without tests and `tests/` | 4,000 lines | 5,000 lines |
| Non-test `.blood` files in one folder | 15 | 25 |
| `AGENTS.md` | | 8 KiB |
| Any file | | 256 KiB |

- One concept per file, named for it. No `util`, `helpers`, `common`, `misc`, or `shared`.
- Three files that share a prefix (`clip_*.blood`) move into a folder (`clip/`).
- Before adding to a file that already warns, split out the part you are changing, in its own pull request.
- Split functions longer than about 60 lines.
- Tests go beside the code, in `<name>_tests.blood` or `<name>.test.js`.
- When a folder has traps of its own, give it a short `AGENTS.md`.

## Rules

- **JavaScript stays a thin layer.** If Blood can do it, it goes in Blood. [ARCHITECTURE.md](ARCHITECTURE.md) lists what is left for JavaScript.
- **The format lives in Rhumb Tile.** Do not change it here, and do not write a second reader for it here.
- **Never trust a map file, a request, or a server's answer.** Check every length and offset before using it. Bad input returns an error; it never crashes, hangs, or reads past the end.
- **No speed claim without a measurement** that anyone can repeat.
- Measure before optimizing, and keep only changes that measure faster.
- **Code of others:** you may read MapLibre's source, only the pinned one in `.cache/maplibre/maplibre-gl-*/src`, for formulas, constants, and what is drawn in which order. Write our own code in our own structure: do not paste or translate files or functions. Never open the source of Mapbox GL JS: it is not open source. What closely follows someone else's work is credited in `THIRD-PARTY-NOTICES.md` in the same pull request.
- **No Python.** Write tools in Blood, or in Bash when they are small. The guardrails check this.
- **Docs stay short.** The README says in a sentence or two what this is, then how to start. No lists of features there, and do not add to it for each change. In `THIRD-PARTY-NOTICES.md`, credit is one short table row.
- Keep one way to do each thing. When you replace something, delete the old version in the same pull request.
- Keep changes small, and keep `main` working.
- Ask before adding dependencies, vendored code, fonts, icons, or test data.
- Keep downloads, toolchains, and map data in `.cache/`, which git ignores.

## Blood notes

- On Linux, linking needs LLVM's `lld`. GNU `ld` fails with "TLS definition mismatches non-TLS reference". The setup script handles this.
- `blood check` does not notice an `@export` whose name is missing from `wasm/package.blood`. Only the build does.
- Between two calls from JavaScript, `std.hot` keeps what a map remembers. Plain pointers cannot.
- Steps through JSON, such as `next_field`, are copied into every place that calls them, which makes the download large. Call those in `pkg/tiles/json_steps.blood`.
- A raw text such as `r#".."#` ends at the first `"#`, so a color like `"#fff"` cannot be in one.
- A method on a `priv` struct cannot be called from another file, even in the same package.

## Before you finish

1. Run `scripts/check.sh`: the guardrails, then `blood check`, `blood lint` and `blood test`, then the library in a browser.
2. If you changed `pkg/expression/`, run `scripts/expressions.sh`, and take what is right now off `tools/expressions/waiting.txt`.
3. If you changed what is drawn, run `scripts/samples.sh`, then `scripts/compat.sh --update`, and commit the new passes. Never loosen what a test allows, and never take a test off the list.
4. If you changed the guardrails, also run `scripts/guardrails_test.sh`.

In a new clone, run `git config core.hooksPath .githooks` once so the guardrails run before every push.

## Pull requests

- Never credit an AI tool as an author or co-author, or add a "Generated with" line, in commits or pull requests.
- Only `swork1` and the Google Labs Stitch app can open pull requests or create branches.
- GitHub Actions runs the same checks on every pull request, on Linux and Windows. A newer push stops the older run.
- [pull-requests.yml](.github/workflows/pull-requests.yml) squash-merges what passes, oldest first, and deletes the branch. Open a draft to hold one back.
- GitHub blocks `pull_request_target` on public repositories. A policy in this repository's Actions settings allows it for that one workflow. Do not use it in another.
- If yours conflicts or fails a check, you get one comment per commit. Fix it and push. For a conflict, merge `main` into your branch; do not force-push.

## This repo is public

Pushed history stays public. Keep these out of commits, pull requests, and issues:

- secrets, tokens, and credentials, including map keys;
- personal details, home folder paths, and machine names;
- session IDs, chat logs, plans, and private notes;
- the names or details of private projects;
- raw logs, benchmark dumps, and build output.

The guardrails catch common cases in files and commits, but not in pull request or issue text. To block more words, list them one per line in `.git/info/private-words`, which git never commits.
