# BRIMM Video Studio — Comprehensive Codebase Review

**Reviewed commit:** `86a1422` (`main`, 2026-11-30)  
**Scope:** Full read-only audit of `tool/` (~53,400 non-test LOC across 125 JS/MJS modules, 15 macOS SwiftUI app sources, 5 Swift CLI helpers, 4 zsh/sh build & install scripts, Python offline style helper, Claude Code guard/hook layers, and GitHub Actions CI).

---

## Executive Summary

BRIMM Video Studio is an unusually disciplined, zero-dependency Node.js (>=22) + Swift + zsh codebase with strong fail-closed privacy instincts, thorough documentation (`CLAUDE.md`, `docs/wiki/`, `docs/memory/`), strict schema validation at cross-repo boundaries (`brimm-operations` hand-off contracts), zero `TODO`/`FIXME` debt markers in production code, and ~8,100+ tests across 230 test files.

However, the rapid addition of three complex subsystems—**the macOS SwiftUI/Sparkle app**, **the open-lock guard**, and **Reel Kit**—alongside legacy two-mode (`dev` vs `installed`, Dropbox vs local Mac) branching has introduced concrete security, concurrency, lifecycle, and structural issues:

- **13 High-severity findings** spanning guard/sandbox bypasses (`Glob`/`Grep` brace expansion, `wordsStayIn` filter parsing, `searchRoot` whitespace/tilde handling, open-lock `tasks` fallback, strict-lock held-chat leak into `Artifact`/`reelkit style`), Sparkle update/quit deadlocks and stalled installs, missing active locks in `busy.js:idleWhy`, destructive pre-validation deletes (`dropbox.js:replaceIn`, `filing.js:finishLate`), non-atomic lock takeover (`run.js:takeLock`), dead in-lock guards in Reel Kit `revise`, Zoom speaker-redaction leaks (`sessions.js:isHers`), and an unquoted zsh glob comparison on Sparkle's public signing key (`release.sh`).
- **26 Medium / Medium-High findings** across process/pipe lifecycles, SBPL profile rule ordering, atomic-write filename collisions, Reel Kit swap rollback and local server races, offline font resolution, setup protocol state desyncs, `install.sh` atomicity, and CLI error handling.
- **17 Circular ESM Import Cycles** and a **7,411-line monolith (`tool/edit.js`)** that increase coupling and regression risk.

### Environment & Test Verification Note
- GitHub Actions CI (`.github/workflows/tests.yml`, Ubuntu + Node 24) is **green** on `main` (~1m30s).
- Running `node --test` locally on a Linux `overlayfs` container (Node 22.23.5) produced 7,945 passes and 146 failures caused by `tool/dropbox.js:46` (`onSameDisk`), which checks `statSync(from).dev === statSync(folder).dev`. On Linux `overlayfs`, files and directories in the same folder report different `st_dev` IDs (upper fs vs overlay pseudo-device), causing every `cloneIn` call to fail outside `ext4`/APFS.

---

## Findings Index

| ID | Severity | Area | Location | Summary |
|---|---|---|---|---|
| **SEC-1** | **High** | Reel Kit Guard | `tool/reel-kit-worker-tools.js:197, 476-482` | `Glob`/`Grep` brace expansion (`{/etc/passwd,a}`, `{..}/x`) bypasses `tamePattern` outside sandbox |
| **SEC-2** | **High** | Reel Kit Guard | `tool/reel-kit-worker-tools.js:242-257` | `wordsStayIn` path/scheme checks bypassed by leading spaces in quoted filter args and non-flag `movie=`/`amovie=` |
| **SEC-3** | **High** | Open Lock | `tool/places.js:333-353`, `tool/open-lock.js:265-272` | `searchRoot` misses whitespace trim, `~user`, and brace-`..`, letting `Grep`/`Glob` search gated/carved places |
| **SEC-4** | **High** | Open Lock | `tool/open-lock.js:172-175, 254`, `tool/studio.js:303-312` | Open-lock fallback to `todays()` re-opens `tasks` TOCTOU symlink-swap `Read` carve-out |
| **SEC-5** | **High** | Session Privacy | `tool/studio.js:386`, `tool/reel-kit-style-chat.js:234-241`, `tool/open-lock.js:210-216` | Strict-lock held chats not blocked from `Artifact`/`ArtifactComments` or `reelkit style change`; `heldMay` too broad |
| **SEC-6** | **High** | Session Privacy | `tool/sessions.js:65-75, 97-105` | `isHers` leaks client names inside parentheses/brackets or alongside `"Sallie"` without separator |
| **SEC-7** | **High** | Release Security | `tool/studio-app/release.sh:141-142` | Unquoted RHS in zsh `[[ $key == $app_key ]]` allows glob matching on Sparkle public key |
| **CON-1** | **High** | Mac App / Sparkle | `tool/studio-app/Sources/AppDelegate.swift:158-177`, `AppModel.swift:512-586`, `StatusViews.swift:209-234` | Permanent Quit deadlock (blocks Cmd+Q/logout/shutdown) if `busy.js` returns `cannotTell` while holding |
| **CON-2** | **High** | Mac App / Sparkle | `tool/studio-app/Sources/SparkleUpdater.swift:55-83`, `AppModel.swift:120-139, 591-602` | Unconditional relaunch postponement stalls install-on-quit; quitting from `.offered` leaves `updating.json` stale |
| **CON-3** | **High** | Update Safety | `tool/busy.js:206-229` | `idleWhy` misses `workcopy.lock`, `late-check.lock`, `answer.lock`, and Reel Kit locks |
| **CON-4** | **High** | Locking | `tool/run.js:102-121`, `tool/unedited.js:1599` | Non-atomic `takeLock`, TOCTOU stale takeover, and unconditional `rmSync` unlock |
| **CON-5** | **High** | Setup Lifecycle | `tool/setup/install.js:67-84, 126-133, 164-168, 233-245` | `runProgram` resolves on `AbortError` before child exits, racing `rmSync` cleanup and orphaning installers |
| **DATA-1** | **High** | Dropbox Safety | `tool/dropbox.js:35-43, 60-89` | `replaceIn` deletes target before checking `from`/`sameDisk`; `cp -c` can overwrite/delete concurrent files |
| **DATA-2** | **High** | Pipeline Cleanup | `tool/filing.js:1538-1551` | `finishLate` deletes work copies and drop file *before* removing the pending record |
| **RK-1** | **High** | Reel Kit Logic | `tool/reel-kit-commands.js:793, 1233-1255`, `tool/reel-kit-project.js:217-218`, `tool/reel-kit-worker.js:594, 617` | In-lock `changedInApp` & `rendered` guards in `editNow` are dead code after `markQueued` sets `state: "queued"` |
| **CON-6** | **Med-High** | Storyboard Lock | `tool/storyboard-opening.js:195-264` | `underLock` stale takeover race; `writeRegistry` temp-file 1 ms collision |
| **CON-7** | **Med-High** | Originals Cleanup | `tool/originals.js:235-236, 327, 343-395` | Deletes Mac original without re-verifying Dropbox copy under lock; null-deref & held filename log leak |
| **CON-8** | **Med-High** | Episode Lock | `tool/detached.js:209-224` | `runDetached` leaks `episode.lock` if result serialization throws (no `finally`) |
| **CON-9** | **Med-High** | Atomic Writes | `tool/episode.js:643-658`, `filing.js:653, 2071`, `settings.js:320, 1388` | Shared `.writing` temp filenames without PID/nonce + unlocked read-modify-write on `written.json` |
| **CON-10** | **Med-High** | Watchdog | `tool/guard.js:86-98`, `unedited.js:355`, `finish.js:896` | Unhandled rejection in `setTimeout(look)`, leaked timer, and two unguarded `ffmpeg` callers |
| **SEC-8** | **Med-High** | CLI Privacy | `tool/edit.js:7347-7408`, `tool/unedited.js:1812-1848` | Missing `.catch()` on top-level CLI promises can leak client-named paths in stack traces |
| **SEC-9** | **Medium** | Reel Kit Guard | `tool/reel-kit-worker-tools.js:391-399` | `cardRender` output check bypassed by quoted `"--output"`, and output path skips `studioOwn` |
| **SEC-10** | **Medium** | Reel Kit Sandbox | `tool/reel-kit-render.js:192-197, 215-218` | `renderProfile` emits `installed` allows *before* `$HOME` deny (SBPL last-match-wins breaks `$HOME` tools) |
| **SEC-11** | **Medium** | Reel Kit Sandbox | `tool/reel-kit-worker-tools.js:71-72` | `ownEditRules` omits `/**` for folder `OWN_NAMES` (`.claude`, `.git`) |
| **SEC-12** | **Medium** | Open Lock | `tool/studio.js:65-67, 126-161, 198-226` | `openSettingsOf` omits `/feedback` & survey disable env vars |
| **SEC-13** | **Medium** | Lock Checks | `tool/loosened.js:512-531, 653-673`, `chain.js:65-72`, `open-lock.js:518-520` | `sourceWhy`/`skillsWhy`/`argsOf`/`guardAnswer` fail-open gaps |
| **SEC-14** | **Medium** | Setup Security | `tool/setup/install.js:31-34, 118, 226-244` | Missing `--proto =https --proto-redir =https` in `curl`, unvalidated `modelPin`, predictable `.part` paths |
| **SEC-15** | **Medium** | Build Scripts | `tool/studio-app/common.zsh:35, 37`, `build-vendor.sh:45` | Unquoted RHS glob matching in zsh watched-folder and `$HOME` safety guards |
| **SEC-16** | **Medium** | Build Scripts | `tool/studio-app/build-vendor.sh:137-141`, `fetch-sparkle.sh:56-60` | Unverified `.part` download moved to trusted path *before* SHA-256 verification |
| **DATA-3** | **Medium** | Dropbox Checks | `tool/dropbox.js:120-143, 283-287` | `isWhole` fails open on malformed `stat` (`NaN & SF_DATALESS === 0`); `sameBytes` size-growth TOCTOU |
| **DATA-4** | **Medium** | Disk Cleanup | `tool/free.js:301-302, 336-348` | `freeEpisode` deletes without holding episode/workcopy locks; `sizeOf` widens TOCTOU window |
| **DATA-5** | **Medium** | Mac App Mover | `tool/studio-app/Sources/Mover.swift:52-76` | Trashes existing app *before* `moveItem` succeeds; fixed `.moving` staging path |
| **RK-2** | **Medium** | Reel Kit Style | `tool/reel-kit/style-offline.py:33-38, 64-65`, `reel-kit-style.js:406-417, 634-635` | Offline style cannot resolve `Allison` (`Allison-Regular.ttf`) and loses unused Josefin Sans weights after adoption |
| **RK-3** | **Medium** | Reel Kit Install | `tool/reel-kit-install.js:161, 188, 201-208`, `reel-kit-swap.js:49-51, 74-108` | Commit failure & global `committed` marker can roll back a succeeded install across versions |
| **RK-4** | **Medium** | Reel Kit Server | `tool/reel-kit-commands.js:886-976` | `storyboard ... local` port 8765 bind race, orphan server leaks, and unlocked concurrent runs |
| **RK-5** | **Medium** | Reel Kit Races | `tool/reel-kit-commands.js:573-614, 761-825, 997-1004`, `reel-kit-style-chat.js:502-505` | Spawn-before-mark clobbers `studio.json`; concurrent `start` enqueues duplicate edits |
| **RK-6** | **Medium** | Reel Kit UX/Logic | `tool/reel-kit-commands.js:224-227, 742-828, 981-1007, 1258-1262`, `reel-kit-style-chat.js:347-352, 498-508` | Missing `notReady` checks, ignored spawn failure in `installCommand`, silent zero-notes revise |
| **APP-1** | **Medium** | Mac App Processes | `tool/studio-app/Sources/Uninstall.swift:23-60`, `AppModel.swift:561, 615, 626` | `runToEnd` pipe deadlock on grandchild FDs, cross-thread `Process` race, 20s closure retention |
| **APP-2** | **Medium** | Mac App IPC | `tool/studio-app/Sources/EngineClient.swift:54-93, 128-136`, `AppDelegate.swift:178-201` | `EngineClient` never terminates child on cancel timeout; leaked stdout FD wedges `onEnd` |
| **APP-3** | **Medium** | Setup State | `tool/setup/engine.js:114-182, 519-553`, `install.js:365-413`, `AppModel.swift:269-275, 421-445` | Orphaned `signIn` waiters, interactive `apps` event during `installClaude`, `checkForUpdates` hijacking Done |
| **APP-4** | **Medium** | Setup Sign-in | `tool/setup/install.js:288, 303-360, 404` | Predictable PID files, unvalidated `kill`, missing `SIGKILL` escalation, timer handle accumulation |
| **APP-5** | **Medium** | Updates / Version | `tool/update-check.js:163-168`, `tool/app-version.js:49-53` | Unbounded HTTP buffering before size check in `readFeed`; fixed `.writing` temp race in `noteAppVersion` |
| **PIPE-1** | **Medium** | Launch Agent | `tool/filing.js:1740, 1934, 1971` | Uncaught `takeLateCheckLock` failure in `finishDue` aborts entire `importEpisodes` run |
| **PIPE-2** | **Medium** | Temp Cleanup | `tool/filing.js:2002` | `clearRuns` regex misses hyphenated `.runs` prefixes (`let-go-`, `first-hand-off-`, `session-hand-off-`, `resolve-plan-`, `record-`) |
| **PIPE-3** | **Medium** | CLI Parsing | `tool/edit.js:2761` | `--take` without `=` silently corrupts key/value via `slice(0, -1)` |
| **PIPE-4** | **Medium** | Exports / Finish | `tool/exports.js:463, 476`, `tool/finish.js:1256`, `tool/edit.js:2661-2691` | Uncaught `statSync` TOCTOU; uncaught Downloads `rmSync` falsely fails Dropbox; leaked claim on spawn failure |
| **INST-1** | **Medium** | Installer (`zsh`) | `tool/install.sh:310, 350, 632-638, 1120-1126, 1218-1237` | Non-canonical watched-folder check, live plist truncation before `plutil -lint`, dirty toolchain reuse, `-x` without `-f` |
| **LOW-1..6** | **Low** | Various | See Section 4 | `GuidePDF.swift` JS/leak, stale PDF open, missing `pipefail`, Swift helpers, `front-door.js`, Reel Kit hardening |

---

## 1. Security, Privacy & Guardrail Findings

### [SEC-1] [High] `Glob`/`Grep` brace expansion bypasses Reel Kit worker hook path containment
- **Location:** `tool/reel-kit-worker-tools.js:197` (`tamePattern`), `tool/reel-kit-worker-tools.js:476-482` (`allows`)
- **Cause:** `tamePattern` only rejects patterns starting with `/` or `~`, or having a `/`-separated segment literally equal to `".."`. Brace patterns such as `{/etc/passwd,a}`, `{~/.ssh/*,a}`, `{../secret,a}`, or `{..}/secret` pass every check (`"{.."` !== `".."`). Because `Glob` and `Grep` run in Claude Code's unsandboxed host process (outside `workerSandbox`, which wraps `Bash` only) and `WORKER_TOOLS.disallowed` has no `Read()` deny rules, brace expansion bypasses project/kit containment.
- **Recommendation:** Reject `{` and `}` (or reject `..`, leading `/`, and `~` in any brace alternative) in `tamePattern`, and add `Read()` deny rules for gated places as defense-in-depth.

### [SEC-2] [High] `wordsStayIn` path & scheme checks bypassed via leading spaces in quoted tokens and non-flag filter args
- **Location:** `tool/reel-kit-worker-tools.js:242-257` (`wordsStayIn`)
- **Cause:**
  1. `text.split(/[=:,]/)` pieces are never trimmed before `isAbsolute(piece)`, `piece.split("/").includes("..")`, or `join(cwd, piece)`. A double-quoted FFmpeg filter argument like `"movie= /etc/passwd"` or `"drawtext=textfile= /etc/passwd"` splits into `["movie", " /etc/passwd"]`; `isAbsolute(" /etc/passwd")` is `false`, so `join(cwd, " /etc/passwd")` resolves under `cwd` and passes `fits()`. Similarly, `" ../outside"` splits on `/` into `[" ..", "outside"]`, bypassing `.includes("..")`. FFmpeg's filtergraph parser (`av_get_token`) trims leading whitespace before option values.
  2. Line 249 only checks `SCHEME.test(text.slice(text.indexOf("=") + 1))` when `text.startsWith("-")`. Non-flag arguments like FFmpeg filter specs (`movie=concat:a.mp4`, `amovie=lavfi:sine`) bypass `SCHEME.test`, and `movie`/`amovie` open inputs independently of CLI `-i` / `-protocol_whitelist`.
- **Recommendation:** Trim `text` and every split `piece` before checking `SCHEME`, `isAbsolute`, and `..` segments; check `SCHEME` after every `=`/`:` regardless of whether `text` starts with `-`; reject spaces adjacent to `=`, `:`, `,` in non-whole-path words; and disallow `movie`/`amovie` filter inputs if unnecessary.

### [SEC-3] [High] `searchRoot` whitespace / `~user` / brace-`..` bypass lets `Grep`/`Glob` search gated places in open lock
- **Location:** `tool/places.js:333-353` (`searchRoot`), `tool/open-lock.js:265-272` (`openDecision`)
- **Cause:** Unlike `pathOf`/`resolvedOf` (`places.js:291-308`), `searchRoot` neither `.trim()`s `given.path`/`given.pattern` nor expands `~<user>`. For `Grep`/`Glob` with `path: " ~"`, `path: " /Users/<user>"`, or `path: "~<user>"`, `pathsIn` resolves it to the home directory (which is an ancestor of gated places, so `at()` returns `false`), while `searchRoot` treats it as relative to `cwd` (`<folder>/ ~`), so `holds()` also returns `false` and `openDecision` allows it. Claude Code's `expandPath` then trims/expands it and searches the entire home directory—including `carved` gated places (`BRIMM Video Words`, `~/.claude`, `Application Support/Claude`) and `~/BRIMM Video Workshop`, none of which have `Read()` deny rules in `openSettingsOf`. Brace-embedded `..` (e.g., `{..,.}/**`) also bypasses `parts.includes("..")` at lines 341 and 348.
- **Recommendation:** Reuse `resolvedOf`'s trimmed path normalization in `searchRoot`, trim `pattern`, and treat any `pattern` containing `..` (even inside `{...}`) or `~<user>` conservatively (deny or climb to `/`).

### [SEC-4] [High] Open-lock fallback to `todays()` re-opens the `tasks` TOCTOU symlink-swap `Read` carve-out
- **Location:** `tool/open-lock.js:172-175, 227-230, 254` (`todays`, `heldDecision`, `openDecision`), `tool/studio.js:303-312, 388` (`readable`, `guardDecision`)
- **Cause:** `open-lock.js:38-41, 103-105` intentionally excludes `/tmp/claude-<uid>/.../tasks` from `carveOuts` because sandboxed background Bash commands can write under `/tmp/claude-<uid>` and race-swap a symlink between the guard check and unsandboxed `Read` (reaching `carved` places without `Read()` deny rules). However, when `ctx.held` or `ctx.loosened` is true—and a sandboxed Bash command can deliberately trigger `ctx.loosened = true` by creating >20,000 files in `~/BRIMM Video Workshop` (`workshopWhy`)—`openDecision` falls back to `todays()` → `studio.js:guardDecision` → `studio.js:readable`, which **allows `Read` inside `tasks`** (and returns `pass`, risking Claude Code's folder-trust prompt). In addition, `studio.js:306` uses `homedir()` instead of `home` (violating R25) and skips `SESSION_ID` validation.
- **Recommendation:** Disable the `tasks` carve-out whenever invoked from `open-lock.js` (or `openShaped(folder)` is true), validate `SESSION_ID`, and pass `home` explicitly into `readable`.

### [SEC-5] [High] Strict-lock chats holding client session words are not blocked from `Artifact`/`ArtifactComments` or `reelkit style change`
- **Location:** `tool/studio.js:386` (`guardDecision`), `tool/reel-kit-style-chat.js:234-241` (`chatHolds`), `tool/open-lock.js:210-216` (`heldMay`)
- **Cause:** `tool/edit.js:778-791` (`holdWords`) marks held chats on **both** strict-lock and open-lock Macs (and every live Mac currently uses strict lock because `OPEN_LOCK_CLAUDE = null` at `studio.js:45`). Yet:
  - `studio.js:386` calls `openingDecision` for `Artifact`/`ArtifactComments` without checking `chatHeld`, violating Decision 9 (`open-lock.js:247-250`).
  - `reel-kit-style-chat.js:235` returns `false` whenever `lockFor(...) !== "open"`, allowing a strict-lock held chat to pass up to 4,000 characters of client session words into `edit.js reelkit style change "<text>"` → worker → staged style board → `claude.ai` Artifact.
  - On open-lock Macs, `open-lock.js:210-216` (`heldMay`) permits every `namesNoEpisode("reelkit", ...)` subcommand (`install`, `status`, `style`), even when `guardAnswer` forced `held: true` on an unjudgeable call (`open-lock.js:512`).
- **Recommendation:** Enforce `chatHeld` before allowing `NARROW` tools in `studio.js:guardDecision`, remove the `lockFor !== "open"` bypass in `chatHolds`, and limit `heldMay` to read-only `reelkit status` (or deny `reelkit` in held chats).

### [SEC-6] [High] `sessions.js:isHers` leaks client names in Zoom speaker labels and omits them from `visibleNames`
- **Location:** `tool/sessions.js:65-75` (`isHers`), `tool/sessions.js:97-105` (`replaceSpeakers`)
- **Cause:**
  1. `isHers:67-70` strips all `(...)` and `[...]` substrings before checking ownership, then `replaceSpeakers:101` returns the **original unstripped `label` verbatim** and omits it from `map`. A label such as `"Sallie (with Jane Doe)"` or `"Sallie [Jane Doe]"` is sent unredacted to Claude and `"Jane"`/`"Doe"` are never added to `visibleNames`.
  2. `isHers:74` only checks `mine.every((w) => words.includes(w))` with default `sallie = "Sallie"`. Any label containing `"Sallie"` plus extra words without a separator (e.g., a client named `"Sallie Smith"` or `"Sallie coaching Jane Doe"`) returns `true`, leaving client names unredacted across the transcript.
- **Recommendation:** Require every word in a non-show part to come from an explicit allowlist (`mine`, host/device terms) rather than being any superset of `mine`, and disallow or inspect parenthesized/bracketed words before classifying a label as hers.

### [SEC-7] [High] Unquoted RHS in zsh `[[ $key == $app_key ]]` allows glob matching on Sparkle public-key verification
- **Location:** `tool/studio-app/release.sh:141-142`
- **Cause:** `app_key` is extracted raw from `Info.plist` without format validation and compared unquoted on the RHS of `==` inside zsh `[[ ... ]]`:
  ```zsh
  app_key=$(plutil -extract SUPublicEDKey raw -o - "$app/Contents/Info.plist" 2>/dev/null)
  [[ $key == $app_key ]] || stop "..."
  ```
  In zsh, an unquoted RHS of `==` is evaluated as a glob pattern. A malformed or tampered `SUPublicEDKey` containing `*` matches any `$key`.
- **Recommendation:** Quote the RHS (`[[ $key == "$app_key" ]]`) and validate `app_key` against `'^[A-Za-z0-9+/]{43}=$'`.

### [SEC-8] [Med-High] Missing `.catch()` on top-level CLI promises can leak client-named paths in stack traces
- **Location:** `tool/edit.js:7347, 7378, 7390, 7406-7408`; `tool/unedited.js:1812-1830, 1848`
- **Cause:** Setup calls (`contextFor`, `clearOldWords`, `handOverWords` in `edit.js`; `checkClaude`, `findPrograms`, `depsFor` in `unedited.js`) run outside each entrypoint's `try/catch`, and neither top-level promise chain has a `.catch()`. An unexpected throw prints Node's raw stack trace and error message—potentially exposing gated/client-named paths (violating the invariant guarded in `settings.js:1440-1447`).
- **Recommendation:** Add top-level `.catch()` handlers at both CLI entrypoints that emit only a safe error code and set `process.exitCode = 1`.

### [SEC-9] [Medium] `cardRender` output check bypassed by quoted `"--output"`, and output path skips `studioOwn`
- **Location:** `tool/reel-kit-worker-tools.js:391-399` (`cardRender`)
- **Cause:** Lines 391 and 394 only recognize `-o`/`--output` when `!quoted`. Passing `-o ok.mp4 "--output" "/project/renders/out.mp4"` satisfies `outputs.length === 1`, passes `"--output"` and the second path to `others` (which allows any path under `roots.project`), and lets `hyperframes render` write outside `cards/<name>/`. Line 399 also checks `below(card, outReal)` without checking `!studioOwn(roots.project, outReal)`, allowing `-o CLAUDE.md` or `-o studio.json` inside the card directory.
- **Recommendation:** Match `-o`, `--output`, `-o=`, and `--output=` regardless of `quoted`, and enforce `!studioOwn(roots.project, outReal)` on the output path.

### [SEC-10] [Medium] `renderProfile` emits `installed` program read-allows *before* `$HOME` deny (SBPL last-match-wins)
- **Location:** `tool/reel-kit-render.js:192-197, 215-218` (`renderProfile`)
- **Cause:** Line 215 writes `(allow file-read* ...installed...)` *before* line 216 writes `(deny file-read* ...box.denyRead...)` (which denies `$HOME` in both spellings). Because macOS SBPL applies **last-matching-rule-wins**, line 216 overrides line 215 for any `node`, `ffmpeg`, or `ffprobe` living under `$HOME` (nvm, fnm, volta, asdf, `~/.local/bin`). `installed` paths are also missing from ancestor `looks` (`file-read-metadata`) and `bothSpellings`.
- **Recommendation:** Emit `installed` read-allows *after* `(deny file-read* ...box.denyRead...)` (after verifying no `installed` root overlaps a gated place), apply `bothSpellings`, and include ancestor directories in `looks`.

### [SEC-11] [Medium] `ownEditRules` omits `/**` for folder `OWN_NAMES` (`.claude`, `.git`)
- **Location:** `tool/reel-kit-worker-tools.js:71-72` (`ownEditRules`)
- **Cause:** `ownEditRules` emits `Edit(/${root}/**/${spelt})` without `/**`, unlike `tool/studio.js:134` (`Edit(/${w}/**/.claude/**)`). Writes *inside* nested `.claude/` or `.git/` folders (e.g., `cards/c1/.claude/settings.local.json`) are therefore not denied by Claude Code's merged `sandbox.denyWrite` rules, leaving protection entirely to post-run `sweepOwn`.
- **Recommendation:** Emit both `Edit(/${root}/**/${spelt})` and `Edit(/${root}/**/${spelt}/**)` for folder names (or all `OWN_NAMES`).

### [SEC-12] [Medium] `openSettingsOf` leaves Claude Code `/feedback` and transcript-share survey enabled
- **Location:** `tool/studio.js:65-67, 77, 126-161, 198-226` (`settingsOf`, `openSettingsOf`, `openBroken`)
- **Cause:** `settingsOf` sets `env: { DISABLE_FEEDBACK_COMMAND: "1", CLAUDE_CODE_DISABLE_FEEDBACK_SURVEY: "1" }` per `CLAUDE.md`'s session rules, but `openSettingsOf` omits `env` so `openBroken` won't flag `env` as `"other"`.
- **Recommendation:** Include both `env` flags in `openSettingsOf` and validate `isDeepStrictEqual(s.env, want.env)` in `openBroken`.

### [SEC-13] [Medium] Fail-open gaps in lock-integrity checks (`loosened.js`, `chain.js`, `open-lock.js`)
- **Location:** `tool/loosened.js:512-531` (`sourceWhy`), `tool/loosened.js:653-673` (`skillsWhy`), `tool/chain.js:65-72` (`argsOf`), `tool/open-lock.js:518-520` (`guardAnswer`)
- **Cause:**
  - `sourceWhy` inspects only `hooks.SessionStart`, missing other hook events (`PreToolUse`, `PostToolUse`, `UserPromptSubmit`, `Stop`) and unsandboxed command keys (`statusLine`, `apiKeyHelper`, `fileSuggestion`).
  - `skillsWhy:660-668` returns `false` on `readFileSync` errors (fail-open), does not check if `SKILL.md` is a symlink, and uses a narrower YAML front-matter regex than `agentWhy:721-724` (misses trailing whitespace after `---`, quoted `"hooks":`, or flow mappings `{hooks: ...}`).
  - `chain.js:argsOf` splits only on `" --"`, swallowing single-dash flags (`-p`, `-c`, `-r`) into the preceding `--` flag's value.
  - `open-lock.js:518` tests `input.cwd.startsWith(\`${folder}/\`)` without canonicalizing `..`/symlinks, so `<folder>/../other` passes `hers` and is masked as `folder` in `lockLoosened`.
- **Recommendation:** Flag all non-empty `hooks` keys and command-executing settings in `sourceWhy`; align `skillsWhy` with `agentWhy` (fail closed); parse single-dash tokens in `argsOf`; and canonicalize `input.cwd` with `realpathSync.native` before checking `hers`.

### [SEC-14] [Medium] Missing HTTPS-only redirect enforcement and unvalidated `modelPin` in `tool/setup/install.js`
- **Location:** `tool/setup/install.js:31-34` (`modelPin`), `118` (`stageModel`), `226-244` (`installClaudeCode`)
- **Cause:** Both `stageModel` and `installClaudeCode` invoke `curl --location` without `--proto =https --proto-redir =https` (unlike `build-vendor.sh:133` and `fetch-sparkle.sh:52`). `modelPin()` also does not validate `https://` or 64-char hex `sha256` (unlike `claudePin` and `install.sh:596`). Both write to predictable `.part` paths, creating a TOCTOU window in `installClaudeCode:237-240` between hashing, `chmodSync(0o755)`, and executing the downloaded binary.
- **Recommendation:** Pass `--proto =https --proto-redir =https` to both `curl` calls, validate `modelPin`, and stage downloads inside a per-run `mkdtempSync` directory.

### [SEC-15] [Medium] Unquoted RHS glob matching in zsh safety guards (`common.zsh`, `build-vendor.sh`)
- **Location:** `tool/studio-app/common.zsh:35, 37` (`refuse_watched`), `tool/studio-app/build-vendor.sh:45`
- **Cause:** `[[ $folder == $watched || $folder == $watched/* ]]`, `[[ $folder == ${(L)home}/dropbox* ]]`, and `[[ ${(L)out:A} == ${(L)HOME:A} || ${(L)out:A} == ${(L)HOME:A}/* ]]` leave parameter expansions unquoted on the RHS, interpreting glob metacharacters (`[`, `]`, `*`, `?`, `#`, `~`) in paths as patterns instead of literals.
- **Recommendation:** Double-quote the literal variable portions while keeping intentional trailing `*` unquoted (`[[ $folder == "$watched" || $folder == "$watched"/* ]]`).

### [SEC-16] [Medium] Unverified download moved onto final trusted path before SHA-256 verification
- **Location:** `tool/studio-app/build-vendor.sh:137-141` (`fetch_pin`), `tool/studio-app/fetch-sparkle.sh:56-60`
- **Cause:** Both scripts run `mv "$file.part" "$file"` *before* checking `sha256_of`, and then run an unchecked `mv "$file" "$file.rejected"` on mismatch (also with unquoted RHS hash variables). An interruption or failed move leaves an unverified archive at the trusted path.
- **Recommendation:** Verify `sha256_of "$file.part"` first (quoting RHS variables) and move to `$file` only after the digest matches.

---

## 2. Concurrency, Lifecycle & Data-Integrity Bugs

### [CON-1] [High] Permanent Quit deadlock in macOS app when `busy.js` cannot tell during `.holding`
- **Location:** `tool/studio-app/Sources/AppDelegate.swift:158-177`, `AppModel.swift:470-489, 512-548, 572-586`, `StatusViews.swift:209-234`
- **Cause:** When `model.update` is `.offered`, `.unpacked`, or `.holding`, `applicationShouldTerminate` sets `replyOwed = true`, calls `model.holdForQuit()`, and returns `.terminateLater`. If `queueBegin` fails, `look()` exceeds `lookLimit`, or `busy.js idle-why` fails/returns `CANNOT_TELL`, `gated(.cannotTell)` sets `updateLine = updatesCannotTell` without calling `replyToQuit()` or `endCheck()`. Unlike `.waiting`, `.holding` has no 30-minute timeout (`AppModel.swift:530` checks `update == .waiting` only), `UpdatesPage` renders no Cancel/Quit button in `.holding`, and all subsequent Cmd+Q / logout / shutdown requests hit `if replyOwed { return .terminateLater }`. The app becomes unquittable except via Force Quit and blocks macOS logout/shutdown.
- **Recommendation:** Add a bounded timeout or explicit escape hatch (e.g., "Cancel update and quit" in `.holding`) that clears the update marker and replies to `NSApp.reply(toApplicationShouldTerminate:)`.

### [CON-2] [High] Sparkle relaunch postponement stalls install-on-quit, and quitting from `.offered` leaks `updating.json`
- **Location:** `tool/studio-app/Sources/SparkleUpdater.swift:55-63, 73-83`, `AppModel.swift:120-139, 512-516, 591-602`
- **Cause:**
  1. **Stalled install-on-quit from `.unpacked`:** `shouldPostponeRelaunchForUpdate` unconditionally stores `installKept = installHandler`, calls `onInstallAsked?()`, and returns `true`. When the user presses Cmd+Q from `.unpacked` (`installKept == nil`), `holdForQuit()` transitions to `.holding` → after 2 idle ticks `gated(.go)` sets `update = .installing`, calls no-op `updater.install()`, and calls `replyToQuit()`. When Sparkle hooks termination and calls `shouldPostponeRelaunchForUpdate`, `AppModel.init:136` ignores `onInstallAsked` because `self.update` is `.installing` (not `.offered || .unpacked`), yet `SparkleUpdater` returned `true` — `installHandler()` is never invoked and the update hangs.
  2. **Stale `updating.json` on quit from `.offered`:** Quitting from `.offered` transitions to `.holding`, refreshes `updating.json` in `gated(.go)`, calls no-op `updater.install()`, and quits without calling `queueEnd` — blocking imports for 2 minutes (`UPDATING_HOLD_MS`) and never kicking launchd.
  3. **Retained `installKept` & unchecked `queueBegin`:** `installKept` is never cleared on `onSkipped`/`onEnded`, and `AppModel.swift:594` ignores `queueBegin`'s exit status before calling `updater.install()`.
- **Recommendation:** Return `false` from `shouldPostponeRelaunchForUpdate` when already in `.installing`; handle quit from `.offered` via `endForQuit()`/`queueEnd`; clear `installKept` on skip/end; and verify `status == 0` in `gated(.go)` before installing.

### [CON-3] [High] `busy.js:idleWhy` misses active transcode, late-check, answer, and Reel Kit locks
- **Location:** `tool/busy.js:206-229` (`idleWhy`)
- **Cause:** `idleWhy` checks `launchdPid()`, `importLockPid()`, `lockOf` (`episode.lock`), and `whenReadyLockOf` (`when-ready.lock`), but omits:
  - `workCopyLockOf` (`tool/workcopy.js:553`) — active detached 4K/HDR `ffmpeg` transcodes.
  - `lateCheckLockOf` (`tool/filing.js:807`) — active Dropbox late-check reconciliation.
  - `answerLockOf` (`tool/edit.js:5093`) — active `kind` card answers.
  - Reel Kit locks (`tool/reel-kit-worker.js:53`, `tool/reel-kit-install.js:31`).
  Sparkle updates and `install.sh` can therefore overwrite binaries/files underneath running transcodes or Reel Kit workers.
- **Recommendation:** Check all lock types in `idleWhy` via a shared lock registry.

### [CON-4] [High] Non-atomic lock creation, TOCTOU stale takeover, and unconditional unlock in `run.js` / `unedited.js`
- **Location:** `tool/run.js:102-121` (`takeLock`), `tool/unedited.js:1599` (`uneditedFolder`)
- **Cause:** `writeFileSync(lock, String(process.pid), { flag: "wx" })` creates an empty file before writing PID bytes; a concurrent waiter hitting `EEXIST` can read `""` (`pid = 0`) and immediately `rmSync` the live lock. Stale-lock takeover has no `.takeover` guard (two waiters race to remove each other's newly acquired lock), `catch (e)` ignores `e.code !== "EEXIST"`, and `unedited.js:1599` unlinks `lock` in `finally` without checking ownership.
- **Recommendation:** Adopt `detached.js`'s proven hard-link + `.takeover` + ownership-verified release protocol in `run.js` (keeping it synchronized with `brimm-operations`).

### [CON-5] [High] `setup/install.js:runProgram` resolves on `AbortError` before child exits, racing `rmSync` cleanup
- **Location:** `tool/setup/install.js:67-84` (`runProgram`), `126-133`, `164-168`, `185-186`, `233-245`
- **Cause:** Passing `{ signal }` to `spawn` causes Node to send `SIGTERM` and immediately emit `'error'` (`AbortError`) *before* the child exits. `child.on("error", () => end(null))` resolves `runProgram` immediately while `curl`, `npm`, or `claude install` is still running and writing files. Callers immediately run `rmSync` / `dropToolchain` concurrently with the live child, risking `ENOTEMPTY`, recreated files, and orphaned installers after cancellation.
- **Recommendation:** Manage abort manually (kill process group with `SIGTERM`, escalate to `SIGKILL` after a grace window) and resolve only on `'close'` (or spawn failure when `!child.pid`).

### [DATA-1] [High] `dropbox.js` `replaceIn` deletes target before validating preconditions; `cloneFile` can overwrite/delete concurrent files
- **Location:** `tool/dropbox.js:35-43` (`cloneFile`), `60-82` (`cloneIn`), `86-89` (`replaceIn`)
- **Cause:**
  - `replaceIn` calls `rmSync(to, { force: true })` *before* `cloneIn` checks that `from` exists and `sameDisk(from, dirname(to))` is true. Missing `from` or cross-disk target permanently deletes the existing Dropbox file before throwing `"Nothing was copied."`
  - On macOS, `cloneFile` runs `/bin/cp -c from to`, which overwrites `to` if another writer or Dropbox creates `to` after `existsSync(to)` (unlike the Linux `COPYFILE_EXCL` fallback). On failure/size mismatch, `cloneIn:76` unlinks `to`, deleting the concurrent writer's file.
- **Recommendation:** Check `existsSync(from)`, `existsSync(dirname(to))`, and `sameDisk` in `replaceIn` prior to unlinking `to`. On macOS, use a small `clonefile(2)` helper (atomically fails with `EEXIST` without overwriting) and never unlink `to` on `EEXIST`.

### [DATA-2] [High] `filing.js:finishLate` deletes work copies and drop file *before* removing the pending record
- **Location:** `tool/filing.js:1538-1551` (`finishLate`)
- **Cause:** Lines 1539 and 1541 delete `pending.work` and `pending.drop` before line 1547 deletes `pendingFile(...)`. A crash or permission error on line 1547 leaves the pending active on the next run with its recovery copies and original already gone (unlike `checkRecord:1130-1131` and `checkFinal:1343-1344`, which remove the pending first).
- **Recommendation:** Remove the pending file and status marker *before* deleting `pending.work` and `pending.drop`.

### [CON-6] [Med-High] `storyboard-opening.js` stale-lock takeover race & `writeRegistry` temp-file collision
- **Location:** `tool/storyboard-opening.js:195-264` (`underLock`, `writeRegistry`)
- **Cause:** `underLock:224-228` lacks a takeover guard, allowing two waiters seeing a stale lock to unlink each other's fresh lock; if `readPlain` returns `null` twice, `again === text` evaluates `true` and unlinks `file`. `writeRegistry:256` uses `${file}.${process.pid}.${Date.now()}.writing` with `flag: "wx"` and no random suffix, colliding if two writes happen in the same millisecond within one process.
- **Recommendation:** Add an atomic `.takeover` guard, require `text !== null` before unlinking, and append random hex bytes to `writeRegistry`'s temp filename.

### [CON-7] [Med-High] `originals.js` deletes Mac original without re-verifying Dropbox copy under lock; null-deref & log leak
- **Location:** `tool/originals.js:235-236, 327, 343-395` (`checkOriginal`, `move`, `check`, `putAway`)
- **Cause:**
  - `check()` verifies `e.to` (up to 20s `uploadedOf` + multi-GB byte comparison) *outside* `lockOf`, then acquires `lockOf` and deletes `e.from` (`originals.js:385`) without re-checking that `e.to` is still whole at `e.bytes`.
  - It checks `workCopyLockOf` at line 363 without holding it (and never locks `p.of.name`), racing with concurrent `workcopy` or parent-plan commands reading `e.from`.
  - Lines 236 and 327 dereference `read.record.local.original` and `read.record.files[rel]` without guarding `local`/`files` as objects.
  - On `rmSync(e.from)` error (line 388), `putAway()` deletes the pending instead of retrying, permanently orphaning the Mac file; if `putAway()` fails when `held` is true (lines 221, 227, 373), line 148 logs raw `shown` instead of `heldName`.
- **Recommendation:** Re-verify `e.to` size/wholeness inside the lock right before `rmSync(e.from)`; coordinate with `workCopyLockOf`/parent lock; guard `local`/`files`; retry transient `rmSync` errors; and pass redacted labels to `putAway()`.

### [CON-8] [Med-High] `detached.js:runDetached` leaks `episode.lock` if result serialization throws
- **Location:** `tool/detached.js:209-224` (`runDetached`)
- **Cause:** `resultOf(done)` (line 209) and `done.footageFailed.map(clean)` (line 211) run outside `try/catch` and before `releaseEpisodeLock(lock, took.text)` (line 219), with no `finally`. An error there leaks `episode.lock` and `caffeinate` (`stopAwake()`).
- **Recommendation:** Move `releaseEpisodeLock` and `stopAwake` into a `finally` block wrapping both `work` and result handling.

### [CON-9] [Med-High] Shared `.writing` temp filenames without PID/nonce + unlocked read-modify-write on `written.json`
- **Location:** `tool/episode.js:643-658` (`noteWritten`), `tool/filing.js:653-654, 2071-2074`, `tool/settings.js:320, 1388`
- **Cause:** All write to `${file}.writing` with no PID/random suffix. In `episode.js:noteWritten`, concurrent processes touching *different* episodes race on shared `written.json.writing` (truncation, `ENOENT` on `renameSync`, or deleting another process's temp file in `catch`) and perform an unlocked read-modify-write on `written.json`, silently losing rev entries.
- **Recommendation:** Introduce one shared `writeAtomic(path, data)` helper using `${path}.${process.pid}.${randomUUID().slice(0, 8)}.writing`, and lock or partition `written.json` per episode.

### [CON-10] [Med-High] `guard.js` unhandled rejection, leaked poll timer, and unguarded `ffmpeg` callers
- **Location:** `tool/guard.js:86-98` (`runGuarded`), `tool/unedited.js:355` (`roughCut`), `tool/finish.js:896` (Story cutting)
- **Cause:** `look` is an `async` function passed directly to `setTimeout(look, every)` with no `try/catch` (any rejection from `resident()` becomes an unhandled rejection) and its timer handle is never cleared in `finish()`, keeping the event loop alive and polling `resident(undefined)` if `spawn` fails synchronously. `stop()` also does not destroy `child.stderr` (risking a hanging `close` if a grandchild inherits stderr). Finally, `unedited.js:355` and `finish.js:896` call `ffmpeg` via `run()` instead of `runGuarded()`, bypassing memory/time watchdogs.
- **Recommendation:** Track and clear the poll timer in `finish()`, wrap `look()` in `try/catch`, guard `child.pid`, destroy stdio on kill, and route the remaining `ffmpeg` calls through `runGuarded`.

### [DATA-3] [Medium] `dropbox.js` `isWhole` fails open on malformed `stat` output; `sameBytes` size-growth TOCTOU
- **Location:** `tool/dropbox.js:120-124, 130-143, 283-287` (`fileFlags`, `isWhole`, `sameBytes`)
- **Cause:** `fileFlags` calls `parseInt(ran.stdout.trim(), 16)` without hex validation, `--`, or a timeout; empty/non-hex stdout yields `NaN`, and `(NaN & 0x40000000) === 0` is `true` (treating a dataless file as whole). `sameBytes` compares `statSync` sizes *before* `openSync`, missing bytes appended after `statSync`.
- **Recommendation:** Validate `/^[0-9a-f]+$/i` in `fileFlags` (with `--` and timeout); in `sameBytes`, open both descriptors first and compare `fstatSync` sizes and `isFile()`.

### [DATA-4] [Medium] `free.js:freeEpisode` deletes without locking and widens TOCTOU window
- **Location:** `tool/free.js:301-302, 336-348` (`freeEpisode`)
- **Cause:** `freeEpisode` polls `runningCommand` without acquiring `lockOf` or `workCopyLockOf`, allowing concurrent `workcopy`/`app`/`originals` runs to start mid-delete. Inside the loop (lines 337-342), `sizeOf(target.path)` traverses the full directory tree *between* `lookAgain(target)` and `rm(target.path, { recursive: true })`.
- **Recommendation:** Hold `lockOf` (and check `workCopyLockOf`) across check-and-delete, and compute `sizeOf` *before* `lookAgain`.

### [DATA-5] [Medium] `Mover.swift:moveApp` trashes existing app before `moveItem` succeeds
- **Location:** `tool/studio-app/Sources/Mover.swift:52-76` (`moveApp`)
- **Cause:** `trash(destination)` runs before `moveItem(atPath: moving, toPath: destination)`. If `moveItem` fails, line 74 deletes `moving` and leaves no app at `destination` (contradicting its doc comment). Lines 55 & 58 also use a fixed staging name `.\(appName).app.moving` inside group-writable `/Applications`.
- **Recommendation:** Stage with a UUID suffix, move existing `destination` to a sibling backup first, move `moving` into `destination`, and trash the backup only on success (restoring it on failure).

---

## 3. Reel Kit Subsystem Bugs & Edge Cases

### [RK-1] [High] In-lock `changedInApp` and `rendered` guards in `editNow` are dead code after `markQueued`
- **Location:** `tool/reel-kit-commands.js:793, 1233-1241, 1255`, `tool/reel-kit-project.js:217-218`, `tool/reel-kit-worker.js:594, 617`
- **Cause:** `reviseCommand:793` calls `markQueued`, overwriting `studio.json`'s `state` from `"ready"` to `"queued"` before `editNow` runs (and `runJob:594` writes `state: "queued"` again before awaiting `macLock`). Inside `editNow`, `why()` and `inLock()` invoke `keptInApp` → `changedInApp(edit.dir, state)` and check `state.state === "rendered"`. Because `changedInApp:218` immediately returns `""` whenever `state.state !== "ready" && state.state !== "rendered"`, both checks are dead code while queued—HyperFrames edits made while `revise` waits on `macLock` are silently overwritten. Furthermore, when `inLock()` *does* refuse a job (e.g., `wasOpened` or session gate), `runJob:617` writes `state: "stopped", why: "refused"` instead of restoring the pre-queue state (`ready`/`storyboard`), blocking subsequent `render` or `app` actions.
- **Recommendation:** Record `queuedFrom` (previous state) in `studio.json`, evaluate `changedInApp` and `rendered` against it while queued, and restore `queuedFrom` if `inLock()` refuses before work begins.

### [RK-2] [Medium] Offline style generation cannot find `Allison` and loses unused Josefin Sans weights after adoption
- **Location:** `tool/reel-kit/style-offline.py:33-38, 64-65`, `tool/reel-kit-style.js:406-417, 634-635`
- **Cause:**
  1. `_local_css` searches for `{family.replace(' ', '')}-{font_style}-{weight}.ttf` (`Allison-normal-400.ttf`), but `tool/brand/fonts/` ships `Allison-Regular.ttf`. Selecting `Allison` (an approved brand font) never matches and produces no `@font-face`.
  2. `makeWorkingCopy` uses `fontsWanted(to, fonts)`, which only copies TTFs *already referenced* in `brand.css`/`board/files.json` (plus `Allison-Regular.ttf`). Once an adopted change omits a weight (e.g., 600 or 700), future style changes never receive those TTFs and can never re-select them offline.
  3. Minor edge cases in `style-offline.py`: `family` is joined into `_fonts_dir` and interpolated into CSS without rejecting `/` or `'`; a trailing `--out` with no value raises `IndexError` on `argv.pop(0)`.
- **Recommendation:** Copy all brand TTFs from `BRAND_FONTS` in `makeWorkingCopy`; map `Allison` normal 400 → `Allison-Regular.ttf` (or ship `Allison-normal-400.ttf`); validate `family` and guard `argv` length.

### [RK-3] [Medium] `reel-kit-swap.js` / `reel-kit-install.js` commit & multi-version recovery bugs can roll back a succeeded install
- **Location:** `tool/reel-kit-install.js:161, 188, 201-208`, `tool/reel-kit-swap.js:49-51, 74-108`
- **Cause:**
  - If `commit(ctx)` throws *before* writing `ctx.paths.committed`, `runInstall:204-208` swallows the error and returns `ok: true` with `.old` backups still present and no commit marker—causing the next `runInstall`'s `recoverAll` to roll back the succeeded install.
  - `paths.committed` is a single global marker across all versions; a subsequent `beside` or new-version install running `recoverAll` unconditionally deletes `committed` (`reel-kit-swap.js:107`) even if an earlier version's `.old` remains. `beside` installs also run `recoverAll` and `.new` cleanup across all `STAGES` rather than `BESIDE` only.
  - In `swapIn:49-51`, if `renameSync(made, target)` fails and the rollback `renameSync(aside, target)` also fails, `target` is stranded at `.old` with no journal entry.
- **Recommendation:** Only treat `commit` errors as `ok: true` (`leftOver`) once `committed` is durably written; store the committed `.old` paths inside the commit marker and remove it only when all listed `.old` entries are cleared; scope `beside` recovery to `BESIDE`.

### [RK-4] [Medium] `storyboard ... local` server lifecycle: port 8765 bind race, orphan leaks, and concurrent call race
- **Location:** `tool/reel-kit-commands.js:886-976` (`localPage`, `stopLocal`)
- **Cause:** `stopLocal` sends `SIGTERM` to `left.pid` (not `-left.pid`) and returns immediately without waiting for exit/port release, racing with the new `serve.py` bind on `127.0.0.1:8765` (`EADDRINUSE`). It never deletes `storyboard-local.json` or escalates to `SIGKILL`. If `writeWhole(localFile)` fails or `startOf(pid)` returns `null`, timeout cleanup calls `stopLocal`, which skips killing the new process—leaking an orphan server. Concurrent calls also race on shared `storyboard-local.log` and `storyboard-local.json`.
- **Recommendation:** Wait for exit (with `SIGKILL` fallback on `-left.pid`) and remove `localFile` in `stopLocal`; kill `-pid` directly on startup timeout; serialize `localPage`/`stopLocal` under a lock.

### [RK-5] [Medium] Spawn-before-mark races clobber `studio.json`; concurrent `start` calls enqueue duplicate edits
- **Location:** `tool/reel-kit-commands.js:573-614, 761-763, 791-793, 823-825, 997-1004`, `tool/reel-kit-style-chat.js:502-505`
- **Cause:** `goCommand`, `reviseCommand`, `resumeCommand`, `renderCommand`, and `style resume` spawn the detached child *before* writing `queued`/`rendering` to `studio.json`; a fast child updating `studio.json` gets clobbered by the parent's late write. In `startCommand`, `startWhy` runs outside `queueFile.lock` and `enqueue` (`reel-kit-worker.js:235-238`) does not deduplicate live `(episode, key)` entries, letting concurrent `start` calls enqueue duplicate versions.
- **Recommendation:** Write `queued`/`rendering` before spawning (matching `style change`) and deduplicate live `(episode, key)` entries atomically inside `changeQueue`'s lock.

### [RK-6] [Medium] Missing `notReady` checks, unchecked spawn in `installCommand`, and silent zero-notes revise
- **Location:** `tool/reel-kit-commands.js:224-227, 742-828, 981-1007, 1258-1262`, `tool/reel-kit-style-chat.js:347-352, 498-508`
- **Cause:**
  - `goCommand`, `reviseCommand`, `resumeCommand`, `renderCommand`, and `style resume` omit `notReady(ctx)` before mutating state and telling the user the job started; the detached half then fails in `inLock` and wipes prior state (e.g., `why: "usage"`).
  - `editNow` `inLock:1258-1262` defaults `readNotes(edit.dir) ?? []`, turning corrupt/unreadable `notes.json` or zero pending change notes into a silent zero-note revise with `notesUsed: 0`.
  - `installCommand:225` ignores `startDetached`'s returned `pid` and reports `"Started"` (exit 0) even on spawn failure.
  - `reel-kit-style-chat.js:347-352` marks an earlier `stopped` style change `"dropped"` *before* confirming `startDetached` succeeded.
- **Recommendation:** Check `notReady(ctx)` upfront in every chat job starter; refuse in `editNow` when `readNotes` is `null` or yields 0 change notes; validate `Number.isInteger(pid)` in `installCommand`; drop the prior style change only after spawn succeeds.

---

## 4. Core Pipeline, Mac App, Setup & Build Script Bugs

### [APP-1] [Medium] `Uninstall.swift:runToEnd` pipe deadlock, cross-thread `Process` race, and 20s retention
- **Location:** `tool/studio-app/Sources/Uninstall.swift:23-60`, `AppModel.swift:561, 615, 626`
- **Cause:** On timeout, `runToEnd` signals only the direct child PID (not its process group); if a grandchild (`launchctl`) inherits stdout/stderr and hangs, `readDataToEndOfFile()` blocks forever—wedging the serial `markers` queue and hanging Quit. Calling `child.isRunning`/`child.terminate()` from a global queue concurrently with `waitUntilExit()` is also not thread-safe on `Foundation.Process`, and uncancellable `asyncAfter` blocks retain `child` for 20s per poll.
- **Recommendation:** Run in its own process group (`kill(-pgid, ...)`), use a cancellable `DispatchWorkItem`, and bound pipe reading after timeout.

### [APP-2] [Medium] `EngineClient` never terminates child on cancel timeout; leaked stdout FD wedges `onEnd`
- **Location:** `tool/studio-app/Sources/EngineClient.swift:54-93, 128-136`, `AppDelegate.swift:178-201`
- **Cause:** `EngineClient.cancel()` only writes `{"cancel":true}\n` to stdin; there is no `terminate()` or `deinit` cleanup when `cancelWaitLimit` (5s) expires. `finishIfDone()` waits for both `exited` and `outputRead` EOF; a surviving grandchild inheriting stdout prevents `onEnd` from ever firing, leaking `AppModel.clients[id]` and permanently blocking `AppModel.begin()`.
- **Recommendation:** Add `EngineClient.terminate()` called on `cancelWaitEnded()`, and add a short post-exit deadline for `outputRead`.

### [APP-3] [Medium] Setup protocol & UI state desyncs (`signIn`, `installClaude`, `checkForUpdates`)
- **Location:** `tool/setup/engine.js:114-182, 519-553`, `tool/setup/install.js:365-413`, `AppModel.swift:269-275, 421-445`
- **Cause:**
  - When `endedP` or `limit` wins `Promise.race` in `signIn:382`, `open` and `waiters` in `conversation` are never cleared, leaving stale `sign-in` UI that silently drops answers.
  - `installClaude:521` emits a live `apps` `question` event outside `talk.ask` (with `open === null`), keeping "Continue"/"Back" enabled while clicks are silently discarded.
  - Calling `checkForUpdates()` on `.setup` sets `updatesAfterRun = true` while leaving Setup buttons active; if installation starts before `cancel` is read, `endedRun` still sees `updatesAfterRun == true` and replaces the Done screen with `.updates`.
- **Recommendation:** Clear `open`/`waiters` when `signIn` ends early; disable interactive actions while `installClaude` is working; clear `updatesAfterRun` once `state.installing` becomes `true`.

### [APP-4] [Medium] `setup/install.js:signIn` predictable PID files, unvalidated `kill`, missing `SIGKILL`, timer accumulation
- **Location:** `tool/setup/install.js:288, 303-360, 404`
- **Cause:** Fixed PID files (`claude-login.pid`, `claude-login-cat.pid`) are written via shell redirection `>` (symlink/concurrency hazard); line 288 executes `kill "$c"` without checking `$c` is numeric; `stop()` sends `SIGTERM` with no `SIGKILL` escalation after the 5s wait; and `read()` adds every debounce timer to `timers` without deleting superseded/fired handles.
- **Recommendation:** Use a per-run `mkdtempSync` directory for PID files, validate `$c` is a positive integer, escalate to `SIGKILL` on timeout, and prune `timers` entries on clear/fire.

### [APP-5] [Medium] Unbounded response buffering in `update-check.js` and fixed temp-file race in `app-version.js`
- **Location:** `tool/update-check.js:163-168` (`readFeed`), `tool/app-version.js:49-53` (`noteAppVersion`)
- **Cause:** `readFeed` calls `await response.text()` before checking `APPCAST_MAX_CHARS` (262 KB), allowing unbounded memory buffering. `noteAppVersion` writes to fixed `${file}.writing` with no PID/random suffix and no `try/catch`, racing under concurrent opens.
- **Recommendation:** Stream `response.body` with a strict byte cap; use PID+UUID atomic temp files with cleanup in `noteAppVersion`.

### [PIPE-1] [Medium] Uncaught `takeLateCheckLock` failure in `finishDue` crashes the entire launch-agent run
- **Location:** `tool/filing.js:1740, 1934, 1971` (`finishDue`, `importEpisodes`)
- **Cause:** `finishDue` calls `takeLateCheckLock` outside `try/catch`, and the main calls at lines 1934 and 1971 are unguarded (unlike the interval callback at line 1893). One unwritable episode work directory aborts all other pendings and drop-folder imports.
- **Recommendation:** Wrap per-pending lock acquisition and processing in `try/catch` inside `finishDue`.

### [PIPE-2] [Medium] `clearRuns` regex misses hyphenated `.runs` folder prefixes — permanent crash-temp leak
- **Location:** `tool/filing.js:2002` (`clearRuns`)
- **Cause:** `clearRuns` matches `/^(?:[a-z]+-)?(\d+)-\d+$/`, missing multi-word hyphenated prefixes created across the codebase (`let-go-`, `first-hand-off-`, `session-hand-off-`, `resolve-plan-`, and `record-<pid>` in `put-here.js:127`). Crashed runs leave these directories on disk forever.
- **Recommendation:** Update the regex to `/^(?:[a-z-]+-)?(\d+)(?:-\d+)?$/` and centralize run-dir naming.

### [PIPE-3] [Medium] `--take` without `=` silently corrupts key/value via `slice(0, -1)`
- **Location:** `tool/edit.js:2761` (`finish`)
- **Cause:** `[given.slice(0, given.indexOf("=")).trim(), given.slice(given.indexOf("=") + 1).trim()]` turns `--take main` into `["mai", "main"]` when `indexOf("=")` returns `-1`, passing `.filter(([part]) => part)` instead of rejecting malformed input.
- **Recommendation:** Validate `const eq = given.indexOf("="); if (eq <= 0)` and fail with exit code 2.

### [PIPE-4] [Medium] `exports.js` `statSync` TOCTOU, `finish.js` uncaught Downloads `rmSync`, and `finishEpisode` claim leak
- **Location:** `tool/exports.js:463, 476`, `tool/finish.js:1256`, `tool/edit.js:2661-2691`
- **Cause:**
  - `exports.js:recordsIn` calls unguarded `statSync` after `isFile`, throwing if a file disappears in between (unlike `videosIn:428`).
  - `finish.js:1256` calls unguarded `rmSync(file.path, { recursive: true, force: true })` on Downloads files; an `EPERM` jumps to `catch`, writing `finish.problem.json` and falsely reporting Dropbox copy failure (compare `filing.js:1476-1479`). `recursive: true` on a deserialized file path is also overly broad.
  - `edit.js:finishEpisode` writes a claim and overwrites `finish.asked.json` non-atomically before `startDetached`; if spawning fails (`up === ""`), the claim is leaked.
- **Recommendation:** Wrap `statSync` once in `try/catch`; isolate Downloads cleanup errors from Dropbox status and drop `recursive: true` for single files; write `finish.asked.json` atomically and release claims on spawn failure.

### [INST-1] [Medium] `install.sh` reliability & check bugs
- **Location:** `tool/install.sh:310, 350, 632-638, 1120-1126, 1218-1237`
- **Cause:**
  - Line 634 compares raw `$root` and `$w` without `:A` realpath + `(L)` case-folding, missing symlinks (e.g., `~/Movies` → Dropbox) or APFS case differences when checking transcript-watched folders.
  - Lines 1234-1237 truncate live `$AGENT_FILE` *before* `plutil -lint`, destroying the working plist on error, and call `launchctl bootstrap` immediately after async `bootout` without retry.
  - Failure of `settings.js studio` (line 1228) after `settings.json` was written (line 1218) leaves settings and LaunchAgent pointing at different drop folders.
  - Lines 1120-1126 install HyperFrames directly into `$TOOLCHAIN`, reusing a dirty directory after an interrupted run.
  - `find_program` (line 310) and `find_claude` (line 350) test `[[ -x ... ]]` without `-f`, matching directories.
- **Recommendation:** Canonicalize with `${(L)${...:A}}`; write plist to a temp file → `plutil -lint` → atomic `mv` (with brief `bootstrap` retry); stage HyperFrames install in a sibling temp dir before atomic `mv`; test `-f && -x`.

### Low-Severity Findings (`LOW-1` through `LOW-6`)
- **`LOW-1` (`tool/studio-app/Sources/GuidePDF.swift:20, 53, 73, 127-137`):** Timed-out `NSPrintOperation` permanently leaks `GuidePrinter`/`NSWindow`/`WKWebView` in `printers`; `WKWebView` also leaves JavaScript enabled (`allowsContentJavaScript` should be `false`).
- **`LOW-2` (`tool/setup/guide.js:72-78`, `AppModel.swift:366-376, 638-649`):** `writeGuide` writes a new `.html` without removing a pre-existing `.pdf`; if `makePDF` fails, `openGuide()` opens the stale `.pdf`.
- **`LOW-3` (`tool/studio-app/build-app.sh`, `build-vendor.sh`, `fetch-sparkle.sh`, `release.sh`, `common.zsh`):** All omit `set -o pipefail`; several writes/removals lack `|| stop`; `build-vendor.sh:152` (`top_of`) yields `.` on `./`-prefixed tar entries; `build-app.sh:230-231` checks `-e` without `-L`; `release.sh:83` checks `-e` instead of `-f`.
- **`LOW-4` (Swift CLI helpers & setup checks):** `tool/online-only.swift:25` manually interpolates JSON strings instead of using `JSONSerialization`; `tool/read-through.swift:37` ignores `write()`'s return value (partial write/`EINTR`); `tool/progress.swift:51, 76-82` has non-atomic `panel.pid` creation and `NSNumber` boolean-to-`Int` bridging (`true == 1`); `tool/setup/checks.js:47` (`copyFault`) calls unguarded `statSync` on broken symlinks; `tool/setup/guide.js:51` looks up `MIME` without `Object.hasOwn`; `SetupViews.swift:278-280` does not verify `https` scheme before `NSWorkspace.shared.open`.
- **`LOW-5` (`tool/front-door.js:10, 147-164`):** `normalizeCueKind` misses multi-space `"on  screen"`; `toCueString`/`toShotString` do not percent-encode literal `|` (`%7C`) as expected by `plan.js:partsOf`; `classifyText` JSDoc mentions an `"unknown"` return value that is never produced.
- **`LOW-6` (Reel Kit hardening):** `reel-kit-style.js:230-235` (`writeRecord`) uses fixed `.writing` temp path; `reel-kit-worker.js:529-534` cleans up `macWorkerFile` outside `finally`; `reel-kit.js:107-117` (`fileSha256`) opens files without `O_NOFOLLOW | O_NONBLOCK` / `fstatSync().isFile()`; `reel-kit-worker-own.js:148` (`ownEntries`) exempts top-level `.studio.json*` without verifying `entry.isFile()`.

---

## 5. Architectural Analysis & Improvement Recommendations

### 1. Break Up the God Modules
Five files account for **~26% of the entire non-test codebase**:
- `tool/edit.js` — **7,411 lines** (~80 imports; mixes CLI flag parsing, privacy redaction/gate middleware, context assembly, 30+ commands, a ~310-line conflict resolver, a ~170-line spelling propagator, a ~500-line card-answering state machine, and a ~400-line guide aggregator).
- `tool/filing.js` — **2,076 lines**
- `tool/finish.js` — **1,853 lines**
- `tool/unedited.js` — **1,849 lines**
- `tool/settings.js` — **1,448 lines**

**Recommendation:** Extract `edit.js` command groups into `tool/commands/` (following the clean precedent already set by `tool/reel-kit-commands.js`), separating CLI dispatch, gate/privacy middleware, and domain workflows (`resolve`, `kind`, `finish`, `guide`, `plan`).

### 2. Eliminate the 17 Circular ESM Import Cycles
Static graph analysis of `tool/` reveals **17 circular dependency cycles** despite the team rule in `docs/memory/gotchas.md` ("Break import cycles when they are made"):
- `episode.js ↔ gate.js`
- `filing.js ↔ detached.js`
- `kinds.js ↔ filing.js`
- `filing.js ↔ originals.js ↔ finish.js ↔ filing.js` (plus paths through `app.js`, `guide.js`, `late-wait.js`, `unedited.js`, `workcopy.js`, `exports.js`, `app-history.js`, `sessions.js`, `footage.js`)
- `reel-kit-project.js ↔ reel-kit-worker.js` and `reel-kit-project.js → reel-kit-worker.js → reel-kit-worker-own.js → reel-kit-project.js`

These cycles survive only via function hoisting and workarounds (such as turning constants into lazy functions like `finish.js:1676` to avoid TDZ `ReferenceError`).  
**Recommendation:** Extract low-level path helpers, lock primitives, and pure record predicates into leaf modules (zero internal imports) and add a fast static cycle-check test in `tool/tests/` so new cycles fail CI immediately.

### 3. Consolidate Shared Primitives (Locking, Atomic Writes, Formatting)
Bugs `CON-4`, `CON-6`, `CON-9`, `APP-5`, and `LOW-6` all stem from reimplementing atomic writes and file locks independently across modules:
- **One `writeAtomic(file, content)` helper** (PID + random nonce temp file, `flag: "wx"`, `renameSync`, cleanup on error) replacing all fixed `.writing` writers.
- **One hard-link lock module** based on `detached.js:takeEpisodeLock` / `releaseEpisodeLock`, replacing `run.js:takeLock` and `storyboard-opening.js:underLock`, and registering every lock path in a single table consumed by `busy.js:idleWhy`.
- **Shared text/time helpers** to deduplicate `localStamp`, `localTime`, `capital`, `isObject`, and list formatters across 6+ files.

### 4. Reduce Cross-Repo & Mode Drift
- **Hand-synced copies (`tool/shared/`, `tool/lib.js`, `tool/run.js`) and V1 hand-off fixtures:** Add SHA-256 drift checks (or a shared manifest) for V1 fixtures alongside `contract.test.js`'s V2 hashes, and track upstream sync commits for copied files.
- **Two-mode (`keptOnAMac` vs Dropbox) & V1/V2 branching:** Inline branching across `filing.js`, `finish.js`, `reading.js`, and `edit.js` directly caused parity bugs (`finishLate` vs `checkFinal` cleanup order, `finish.js:1256` vs `filing.js:1476`). Encapsulating storage/handoff operations behind a thin adapter would eliminate duplicated edge cases.
- **Linux `overlayfs` test portability (`dropbox.js:46`):** In `onSameDisk`, comparing `stat(dirname(from)).dev === stat(folder).dev` (directory-to-directory) avoids false negatives on Linux `overlayfs` containers while preserving exact mount-boundary semantics on macOS APFS and Linux `ext4`.

### 5. CI & Test Coverage Enhancements
- **CI runtime headroom:** Full `node --test` already approaches ~4 minutes locally on macOS and 1.5–6.5 minutes on Linux against a 5-minute GitHub Actions timeout (`timeout-minutes: 5`). Consider raising the timeout or splitting tests into fast unit vs integration jobs, and testing **both Node 22 and Node 24** in CI since `tool/package.json` declares `"engines": { "node": ">=22" }`.
- **Add macOS CI runner (optional / nightly):** Because `install.sh`, `studio-app` Swift sources, Sparkle integration, and `sandbox-exec` SBPL profiles skip on Ubuntu, a scheduled/PR macOS job compiling the Swift sources (`swiftc -typecheck` with fetched Sparkle) and running `install.test.js` + `sandbox-exec` tests would catch platform regressions (like `SEC-7`, `SEC-10`, `CON-1`, `CON-2`) before manual checks.

---

## 6. Prioritized Action Plan

### P0 — Fix Immediately (Before Next Beta Release or Reel Kit Production Run)
1. **Security & Privacy Guards:** Fix `SEC-1` (`tamePattern` braces), `SEC-2` (`wordsStayIn` trimming & filter schemes), `SEC-3` (`searchRoot` trim/`~user`/braces), `SEC-4` (open-lock `todays()` `tasks` carve-out), `SEC-5` (strict-lock held-chat check for `Artifact` & `reelkit style change`), `SEC-6` (`sessions.js:isHers` client-name leak), and `SEC-7` (`release.sh` unquoted `$app_key`).
2. **Mac App Update Safety:** Fix `CON-1` (Quit deadlock on `cannotTell` in `.holding`), `CON-2` (Sparkle relaunch postponement & `.offered` quit marker leak), and `CON-3` (`busy.js:idleWhy` missing active locks).
3. **Data Safety & Reel Kit Correctness:** Fix `DATA-1` (`dropbox.js:replaceIn` pre-validation + `clonefile`), `DATA-2` (`filing.js:finishLate` cleanup order), and `RK-1` (dead `changedInApp`/`rendered` in-lock guards in `editNow`).

### P1 — Fix Soon (Hardening & Reliability)
4. **Process & Locking Hardening:** Fix `CON-4` (`run.js:takeLock`), `CON-5` (`setup/install.js:runProgram` `AbortError` race), `CON-6` (`storyboard-opening.js` lock/temp), `CON-7` (`originals.js` re-verify under lock), `CON-8` (`detached.js` `finally`), `CON-9` (shared `.writing` & `written.json`), `CON-10` (`guard.js` timer/rejection + unguarded ffmpeg), `SEC-8` (top-level CLI `.catch()`).
5. **Reel Kit Production Readiness (alongside RK21):** Fix `SEC-9` (`cardRender`), `SEC-10` (`renderProfile` SBPL ordering), `SEC-11` (`ownEditRules` `/**`), `RK-2` (`Allison` & font weights in offline style), `RK-3` (`reel-kit-swap` commit/recovery), `RK-4` (`storyboard local` server lifecycle), `RK-5` (spawn-before-mark races), `RK-6` (`notReady` & empty-notes revise).
6. **Setup, App & Installer Polish:** Fix `APP-1`..`APP-5`, `SEC-12`..`SEC-16`, `DATA-3`..`DATA-5`, `PIPE-1`..`PIPE-4`, `INST-1`.

### P2 — Structural Maintenance
7. Add a static ESM import-cycle test and break the 17 cycles.
8. Extract `writeAtomic` and a single lock-registry module.
9. Split `tool/edit.js` into per-command modules under `tool/commands/`.
10. Add Node 22 + Node 24 matrix and macOS Swift typecheck job in CI.

---

## 7. Notable Strengths

To keep the review balanced, several engineering practices here stand out as unusually strong:
- **Defense-in-Depth Privacy Architecture:** Multi-layer gating (`gate.js`, `secretsOf`/`withoutNames`, `holdWords`, conflicted-copy scanning, `O_NOFOLLOW | O_NONBLOCK` regular-file readers) and careful Unicode APFS case-folding (`foldName`) show deep awareness of real-world macOS/Dropbox/LLM threat models.
- **Thoughtful Dropbox Consistency Model:** Immutable numbered records (`record/NNNN.json`), optimistic concurrency (`expectRev`), rollback detection (`written.json`), and late-check verification directly address macOS File Provider failure modes.
- **Zero-Dependency Portability & Testability:** Pure Node 22+ ESM with consistent dependency injection (`ctx`/`deps`), scripted stand-ins for every external CLI (`claude`, `hyperframes`, `uv`, `reel-kit`, `sandbox-exec`), hash-pinned cross-repo contracts (`contract.test.js`), and explicit policy tests (`no-xcode-tools`, `no-hard-link`, `final-cut-gone`).
- **Clean Verified Boundaries:** `tool/setup/guide.js` + `guide-template.html` properly HTML-escape all outputs; `tool/studio-app/Sources/Agent.swift` handles signal forwarding and `POSIX_SPAWN_SETSIGDEF` cleanly; `build-info.js`, `sparkle.js`, `vendor.js`, and `release.js` enforce strict cryptographic/schema validation.
