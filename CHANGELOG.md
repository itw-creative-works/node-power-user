# CHANGELOG

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/).

## Changelog Categories

- `BREAKING` for breaking changes.
- `Added` for new features.
- `Changed` for changes in existing functionality.
- `Deprecated` for soon-to-be removed features.
- `Removed` for now removed features.
- `Fixed` for any bug fixes.
- `Security` in case of vulnerabilities.

---
## [Unreleased]

## [2.4.3] - 2026-12-24

### Removed
- [#4](../../issues/4) [`135825a`](../../commit/135825a) Thanks [@ianwieds]! - npu is no longer a GitHub action: `action.yml` and `NPU_AGE` are gone. CI needs neither, since `npm ci` installs what the lock file names, and npu held the wait when it picked those versions. The tags `v2.4.0` to `v2.4.2` still hold it.

## [2.4.2] - 2026-12-23

### Changed
- [#3](../../issues/3) [`107a600`](../../commit/107a600) Thanks [@ianwieds]! - npu's own repo now keeps its `package-lock.json` in git, so its checks install the versions named there with `npm ci`. A young release in it no longer stops them.

## [2.4.1] - 2026-12-23

### Changed
- [#3](../../issues/3) [`42e014a`](../../commit/42e014a) Thanks [@ianwieds]! - An install takes the versions the lock file names again, however young, as plain npm does. The wait holds where a version is picked: a package that is added or updated, or a lock that is made. Socket still checks every package.

### Removed
- [#3](../../issues/3) [`42e014a`](../../commit/42e014a) Thanks [@ianwieds]! - npu holds no list of packages that skip the wait: `src/lib/exempt.json` is gone. It follows npm's own `min-release-age-exclude` list, in `~/.npmrc` or, in its place, the project's `.npmrc`. On an npm older than 11.17 every package waits.

### Fixed
- [#3](../../issues/3) [`42e014a`](../../commit/42e014a) Thanks [@ianwieds]! - `npu out` now finds a workspace folder's packages at the root, where npm puts them. It showed `?` as their version, called a good update failed, and `--sync` said that all was up to date.
- [#3](../../issues/3) [`42e014a`](../../commit/42e014a) Thanks [@ianwieds]! - `npu packages` now lists the packages under `optionalDependencies` too.
- [#3](../../issues/3) [`42e014a`](../../commit/42e014a) Thanks [@ianwieds]! - `npu out` now ends with npm's exit code when an install fails, and with 1 when npm says it worked but nothing landed. It ended with 0 before, so a script took a failed update for done.

## [2.4.0] - 2026-12-23

### Added
- [#3](../../issues/3) [`0ecdb6a`](../../commit/0ecdb6a) Thanks [@ianwieds]! - Every install npu runs now takes only releases at least 7 days old, what they bring along included. The packages in `src/lib/exempt.json` and a project's `min-release-age-exclude` lines skip the wait; on an npm older than 11.17 they wait too. `--min-release-age=0` lifts it for one command.
- [#3](../../issues/3) [`0ecdb6a`](../../commit/0ecdb6a) Thanks [@ianwieds]! - `npu npm ci`, and `npu install` in a folder with no `node_modules`, read the age of every release the lock file names. One under 7 days old stops the command before npm starts, and npu names the day it is old enough. So does a registry that does not answer.
- [#3](../../issues/3) [`0ecdb6a`](../../commit/0ecdb6a) Thanks [@ianwieds]! - npu is now a GitHub action. It brings Socket Firewall and sets `NPU_AGE`, and `node "$NPU_AGE" <command>` then runs that one command with the wait, through Socket.

### Changed
- [#3](../../issues/3) [`0ecdb6a`](../../commit/0ecdb6a) Thanks [@ianwieds]! - `npu --force` skips Socket alone: the 7 day wait stays.
- [#3](../../issues/3) [`0ecdb6a`](../../commit/0ecdb6a) Thanks [@ianwieds]! - `npu out` never skips a package that npm exempts from the wait, and it reads the age of the version an update would install, not of the newest one. An age typed with `--min-age` reaches npm too, and `--min-release-age` is the same flag.
- [#3](../../issues/3) [`0ecdb6a`](../../commit/0ecdb6a) Thanks [@ianwieds]! - `npu install`, `npu npm` and `npu npx` print their own lines to stderr, so `npu npm install --json` gives npm's JSON alone on stdout.

### Fixed
- [#3](../../issues/3) [`0ecdb6a`](../../commit/0ecdb6a) Thanks [@ianwieds]! - `npu install ../@scope/package` no longer deletes the project it runs in. npu read the package's name as `../` and removed that folder.
- [#3](../../issues/3) [`0ecdb6a`](../../commit/0ecdb6a) Thanks [@ianwieds]! - `npu install <package>@<version>` and `npu out` now put the installed copy back when npm or Socket refuses the new one, or after `--dry-run`. With `-C <folder>`, the project it was typed in keeps its copy.
- [#3](../../issues/3) [`0ecdb6a`](../../commit/0ecdb6a) Thanks [@ianwieds]! - `npu out` now lists the packages under `optionalDependencies`, with their release date and the type `optional`, and skips a young one like any other. It updated them before without showing them.
- [#3](../../issues/3) [`0ecdb6a`](../../commit/0ecdb6a) Thanks [@ianwieds]! - `npu npm -C sub install` now installs in `sub`. npu took the `-C` as its own too, so npm ended up in `sub/sub`. With `install`, `npm` and `npx`, npu reads `-C` and `--cwd` only before that word.

## [2.3.3] - 2026-11-05

### Security
- [#2](../../issues/2) [`b561850`](../../commit/b561850) Thanks [@ianwieds]! - `npu sync` now hands git the commit message exactly as typed: a `"`, `$`, a backtick or `&` in it no longer reaches a shell, so a message can no longer run a command. npu runs `git commit` and `git push` as argv calls instead of one shell string.

## [2.3.2] - 2026-11-04

### Fixed
- [#2](../../issues/2) [`38fb553`](../../commit/38fb553) Thanks [@ianwieds]! - `npu install`, `npu npm`, `npu npx` and `npu out` now hand npm or npx each arg exactly as typed, on Windows too: `%VAR%`, `&`, `|`, `<`, `>` and inner quotes no longer reach cmd.exe as shell syntax. npu spawns a bin and its args instead of a shell string.
- [#2](../../issues/2) [`38fb553`](../../commit/38fb553) Thanks [@ianwieds]! - A command run through Socket Firewall no longer hangs on a stdin pipe that never closes, as in Git Bash's mintty. sfw now gets npu's stdin only when it is a terminal or a redirected file; piped input reaches the command only with `--force`.

## [2.3.1] - 2026-11-04

### Fixed
- [#1](../../issues/1) [`641b359`](../../commit/641b359) Thanks [@ianwieds]! - On Windows, `npu install`, `npu npm`, `npu npx` and `npu out` no longer hang: the command run through Socket Firewall now shares npu's stdin instead of a pipe npu never closed.
- [#1](../../issues/1) [`641b359`](../../commit/641b359) Thanks [@ianwieds]! - On Windows, an argument with a backslash, tilde or space now reaches npm intact: npu double-quotes it for cmd.exe instead of single-quoting it.

---
## [2.3.0] - 2026-07-01
### Added
- **Local-binary fast path for `npu npx`** — when the binary already exists in `node_modules/.bin/`, the command runs plain (nothing is downloaded, so the firewall has nothing to protect): no sfw startup cost, live output, exact exit codes. `--package`/`-p` runs are excluded — they download regardless of local binaries, so they always stay behind the firewall.
- **`npu npm <args...>`** — sfw-wrapped raw npm passthrough. Used by the shell shims to protect `npm exec|create|init` WITHOUT rewriting their semantics (`npm create X` maps to package `create-X`; the old routing turned it into `npx X`, which runs the wrong package entirely).
- Bare flag queries (`npx --version`, `npx --help`) pass through silently — no download, no firewall, no wrapper output.
- 40 new tests (raw-arg parsing, block-output detection, wrap failure classification, live-streaming timing, end-to-end bin runs for npx and npm). Total: 216 tests.

### Changed
- **`npu npx` and `npu install` pass all trailing flags through to the child** — yargs previously consumed them (`npu npx mgr test --extended` silently dropped `--extended`; `npu i pkg --legacy-peer-deps` lost the flag npm needed). install's curated `-D`/`-E`/`-g` whitelist is gone — every npm flag flows through natively. npu's own `--force` now goes BEFORE the command token: `npu --force npx <cmd>`, `npu --force i <pkg>`.
- Commands wrapped with Socket Firewall now **stream output live** (with color preserved on TTYs via `FORCE_COLOR`) instead of buffering everything invisibly until the process exits.
- Child exit codes are **propagated** — `npu npx` / `npu install` / `npu npm` exit non-zero when the wrapped command fails (previously always exited 0, masking failures in scripts/CI).

### Fixed
- **Failing commands are no longer misreported as firewall blocks.** Any non-zero exit under sfw used to print "Command blocked by Socket Firewall" — even a failing test suite. A block is now only reported when sfw's block report actually appears in the output (detected via sfw-free's report markers: `blocked N package:`, `Blocked Packages (N)`, `SUMMARY: N item(s) blocked`). Ordinary failures print `Command failed (exit N)`.
- On failure, captured stdout is no longer discarded (the old dump-after-exit path printed only stderr when the command failed).
- README drift: the install section pointed at `@socketsecurity/cli` (npu actually checks for `sfw`) and claimed a post-install audit that doesn't run.

---
## [2.2.1] - 2026-06-30
### Fixed
- `npu npx` now gives a useful error when the binary isn't found locally instead of a generic "Command blocked" message. Detects when the binary is defined in the project's own `bin` field and suggests running it directly.

---
## [2.2.0] - 2026-06-29
### Added
- **Released column** in `npu out` / `npu update` table — shows each package's latest version publish date and days since (e.g. `2026-06-24 (5d)`). Fetched in parallel from the npm registry via `npm view <pkg> time --json`.
- **`--min-age <days>` flag** (default: 7) — packages whose latest version was published less than this many days ago are flagged with magenta ⚠ in the table and **automatically skipped** during patch/minor/major updates, unless that version is already installed. Use `--min-age 0` to disable age filtering.
- Skip logging — when packages are skipped for being too new, each is listed with its version and age, plus a hint to override with `--min-age 0`.
- Legend auto-expands to include `⚠ = published < N days ago (auto-skipped)` when recent releases are present.
- 35 new tests covering minAge parsing, tooNew filtering (14 scenarios), release date display logic, daysSincePublish calculation, and live integration validation. Total: 176 tests.

---
## [2.1.8] - 2026-06-22
### Added
- `npu npx` command — wraps `npx` with Socket Firewall (`sfw`) protection, same as `npu install` does for `npm install`. Usage: `npu npx create-react-app my-app`.
- `_NPU_GUARD` env var set at process startup (`cli.js`) — prevents recursion when zsh/PATH wrappers route `npm`/`npx` back to npu in subprocesses.
- CLI alias `--npx` for the new npx command.
- CLI routing test for `npx` positional command resolution.

---
## [2.1.7] - 2026-06-21
### Changed
- Migrated supply-chain protection from Socket CLI (`@socketsecurity/cli`) to Socket Firewall (`sfw`). Install-time wrapping now uses `sfw` as a network proxy — blocks confirmed malware, allows everything else through. Falls back to plain npm if `sfw` isn't installed.
- `npu audit` now uses `socket npm audit` when Socket CLI is installed, falls back to `npm audit` with a suggestion to install Socket CLI for deeper analysis.
- Simplified error handling in `npu install` and `npu out` — removed Socket-specific output parsing (flagged packages, risk tracing) since `sfw` handles blocking at the network level.

### Added
- `test/test-socket.js` — 8 tests covering `isAvailable()`, `check()`, `wrap()`, and `audit()` for the sfw integration. Total: 140 tests.

---
## [2.1.6] - 2026-06-17
### Fixed
- `npu outdated` no longer falsely flags minor-only version bumps as breaking changes (e.g. `electron-builder` 26.8.1 → 26.15.3 was incorrectly showing ⚠). The check now compares actual semver major version numbers instead of relying on ncu tier comparison, which silently broke when ncu omitted a package from its minor tier.
- "Major" menu option in `npu out` no longer appears when all available upgrades are minor bumps — same root cause fix applied to the menu visibility logic.

### Added
- Comprehensive test suite: 132 tests across 7 files covering CLI routing, outdated version classification, `lib/npm` helpers (with temp fixture directories), bump logic, version command, and wait command. The notifly-desktop false-positive scenario is a dedicated fixture test.

---
## [2.1.5] - 2026-06-11
### Fixed
- `npu outdated` installs (Sync and Patch/Minor/Major) now remove the targeted `node_modules` copies before installing — the same stale-lockfile fix applied to `npu install` in 2.1.4. Previously, when `node_modules` was physically stale but the lockfiles already recorded the new versions (e.g. after a Socket-blocked install), `npm install pkg@version` reported "up to date" without installing anything, trapping projects in an endless Reconcile ↔ Update loop where every action "succeeded" but `node_modules` never changed.
- `npu out -r` (Reconcile) is now strictly ahead-only. It no longer falls back to downgrading `package.json` to match a stale install when no packages are ahead — instead it points you at Sync.
- Sync now handles Socket risk-blocks gracefully: it lists the flagged packages, suggests `socket npm update <pkg>` for fixable CVEs in transitive deps pinned by `package-lock.json`, and offers `npu out --sync --force` — instead of crashing with an unhandled rejection.
- The CLI bin now exits with code 1 on command failure instead of crashing with an unhandled rejection (which dumped bundled npm-check-updates source to the terminal).
- `npm test` script invokes `mocha` from PATH — mocha ≥9 ships `bin/mocha.js`, so the hardcoded `./node_modules/mocha/bin/mocha` path no longer exists.

### Added
- Integrity check on every `npu outdated` run: npu compares what `node_modules/.package-lock.json` claims is installed against the packages physically on disk — including transitive deps the table can't show — and warns about desynced copies (the silent-no-op corruption left behind by interrupted or Socket-blocked installs). Platform-skipped optional packages (e.g. `@esbuild/*`, `fsevents`) are correctly ignored.
- **Heal** action for `npu outdated` (menu option + `--heal` flag): removes desynced copies and reinstalls under Socket so node_modules matches the lockfile again, then re-verifies. Runs even when the version table itself is clean.
- Post-install verification for `npu outdated`: after Sync or Patch/Minor/Major installs, npu confirms the requested versions physically landed in `node_modules` and errors loudly if npm silently did nothing.
- `--sync` shortcut flag for `npu out` to install behind packages without the interactive menu.
- Shared `lib/npm.js` helpers (`removeInstalledCopies`, `removeLocations`, `findDesynced`, `verifyInstalled`) used by both `install` and `outdated`.

### Changed
- Failed or Socket-blocked installs in `npu outdated` now restore `package-lock.json` alongside `package.json`. Previously only `package.json` was restored, which could leave the lockfile advanced past the physical files — the exact desync that mints silent no-op installs. Blocked installs deliberately do NOT auto-reinstall the removed copies (that would bypass the Socket block); they stay removed and are reported as missing until resolved.

---
## [2.1.4] - 2026-06-09
### Added
- `--cwd` / `-C` flag to run npu against a different directory (e.g. `npu -C /path/to/project out`).

### Fixed
- `npu install pkg@latest` now actually installs the latest version. Previously npm would report "up to date" due to stale lockfile caching — npu now removes the existing `node_modules` copy before re-installing when an explicit version or tag is specified.
- `npu outdated` discrepancy handling now distinguishes direction: **Sync** installs packages where `node_modules` is behind `package.json`, while **Reconcile** updates `package.json` where `node_modules` is ahead. Previously, Reconcile would always downgrade `package.json` to match an older installed version.

---
## [2.1.3] - 2026-05-18
### Changed
- Bumped `@inquirer/prompts` 8.3.2 → 8.4.3.
- Bumped `npm-check-updates` 20.0.0 → 22.2.0. Verified `ncu.run()` return shape and target filtering (patch/minor/latest) are unchanged from ncu@20 for our usage.
- Bumped `prepare-package` 2.0.7 → 2.1.0.

---
## [2.1.2] - 2026-05-18
### Fixed
- Socket wrap no longer mislabels npm subprocess failures (ERESOLVE, peer-dep conflicts, network errors) as supply chain risk-blocks. The thrown error now carries a `reason` of either `socket-blocked` or `npm-failed`, and `npu install` / `npu outdated` show an honest "npm install failed" message with proper next-step advice instead of misleading Socket bypass instructions.
- Removed `warning` and `alert` from the Socket risk-marker regex to eliminate false positives from unrelated npm output.
- Applied the same exit-code-vs-output discrimination to `socket.audit` so audit subprocess failures aren't mislabeled as risk findings.

---
## [2.1.1] - 2026-04-02
### Added
- Standalone `npu audit` command for running Socket supply chain audit on current dependency tree

---
## [2.1.0] - 2026-04-02
### Added
- Socket CLI supply chain protection for `npu install` and `npu outdated` commands
- New `npu install` (`npu i`) command with Socket wrapping and post-install audit
- `--ignore` flag for outdated command to exclude packages (e.g. `--ignore mocha`)
- `--force` flag to bypass Socket protection with `SOCKET_CLI_ACCEPT_RISKS=1`
- Trace flagged transitive dependencies back to their parent packages
- Suggested retry commands when Socket blocks an install
- Development section in README

### Changed
- Outdated command backs up and restores package.json when installs fail
- Installs target specific package versions instead of generic `npm install`
- Graceful Ctrl+C handling instead of dumping stack traces

### Removed
- `.npmignore` in favor of `package.json` `files` field

### Security
- All installs wrapped with Socket CLI to detect malicious packages before installation

---
## [2.0.1] - 2026-03-15
### Fixed
- Fixed outdated command shortcut flags and options parsing
- Updated tests

---
## [2.0.0] - 2026-02-24
### BREAKING
- Upgraded yargs v16 to v18: updated CLI entry point to use `parseSync()` API
- Upgraded chalk v4 to v5: requires Node 22+ for ESM `require()` support
- Upgraded @inquirer/prompts v7 to v8

### Changed
- Updated all `require('chalk')` to `require('chalk').default` for chalk v5 ESM compatibility
- Improved outdated command menu: Minor/Major options only show when relevant updates exist
- Made breaking changes legend conditional on actual major updates being present
- Updated npm-check-updates to v19.5 and itwcw-package-analytics to v1.0.8

---
## [1.0.0] - 2024-06-19
### Added
- Initial release of the project 🚀

---

## Contributors

- [@ianwieds]

[@ianwieds]: https://github.com/ianwieds
