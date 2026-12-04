# Reel Kit set up back to back (release 3)

Approved by Jason in chat on 3 Dec 2026 ("Yes, build it"), with the coordinator's three review points folded in.

## Why

On a laptop, Reel Kit sets itself up through upkeep's quiet chore (`tool/upkeep.js` reelKitChore, `tool/reel-kit-install.js` quietStep). Each upkeep run does one stage of `QUIET_ORDER`, which has 11 stages. Upkeep runs every 900 s (`StartInterval`) and works only on a quiet run, so an idle laptop takes about 3 hours. Jason asked for it to be faster and picked "back to back" out of four options.

## Goals

- Within one quiet upkeep run, go straight on to the next stage while the Mac stays quiet.
- Everything that works stage by stage today keeps doing so: the locks, the retry and held waits (`REEL_KIT_RETRY_MS`, `REEL_KIT_HELD_MS`), the room wait, upkeep's record (`tool/upkeep-record.js`) and the log line.
- Nothing that waits for a free Mac (setup, repair, Uninstall, the take-over, the window's update) waits longer than it does today.

## Non-goals

These options were set aside by Jason:

- kicking upkeep again 30 s after a stage;
- running the light stages without the quiet rule;
- putting the models beside the kit zip in Dropbox.

## Anti-goals

- Holding Reel Kit's locks across stages, which would keep her chats and edits off for an hour.
- Keeping a laptop on battery awake for over an hour.

## Approaches

1. **Loop in the chore (chosen).** `reelKitChore` takes the kit in hand once (the zip is unpacked once), then calls `quietStep` again after each stage that leaves more to do. Each call takes and lets go its own locks, as today.
2. **Loop in `decide`.** Simple, but each turn calls `kitInHand` again and unpacks the 40 MB zip of 571 files for every stage.
3. **Loop inside `quietStep`, holding the locks.** No gap for a chat or a waiter between stages, and `idleWhy` would say "Reel Kit is being set up" for the whole run.

## Design

### The loop

- `reelKitChore` gains two hooks, `goOn()` and `onStage(got)`.
  - With neither given, it does one stage, as today.
  - After each answer, it goes on only when the answer leaves more to do and `goOn()` says yes. It then calls `onStage(got)` and sets up the next stage with the same kit in hand.
  - Any other answer is returned to `decide`, which writes it as it does today.
  - So every answer is written to upkeep's record and log once, stage by stage, and `reelkit status` stays live.
- An answer leaves more to do when either:
  - it is "done" with `total > 0` and `done < total`;
  - it is "waiting" with reason "slice": a big download still coming down, the slowest part (the models and Whisper, about 1.5 GB).
- Every other answer stops the loop: failed, stale, waiting for room or stopped, skipped (busy, updating, noKit), or Reel Kit whole.

### `goOn()`

Built by `runDeps`. It is true only when all of these hold:

- upkeep has not been told to stop (the chore's signal);
- less than `REEL_KIT_RUN_MS` (60 minutes) has passed since the chore began;
- `quietWhy` is "": no chat in ten minutes, no storyboard page, no shown storyboard in the hour, and no import, episode command or Reel Kit job;
- `updatingWhy` is "": no update marker, which the take-over and the window's update write while they wait;
- nobody holds the one-run lock (`runLockHolder` is 0): a setup, repair, Uninstall or Studio Check;
- the Mac draws from AC power.

### Time limit

`REEL_KIT_RUN_MS` is 60 minutes, and no stage begins after it. A stage is at most `QUIET_STEP_MS` (20 min), so a run ends within about 80 minutes. That fits these facts:

- The Mac app runs upkeep.js with no time limit (UpkeepMain.swift).
- launchd never starts a second upkeep run while one works, so runs never overlap. Firings that fall within a run are skipped.
- The update look (`UPKEEP_LOOK_MS`, 3 hours) runs before the chore in the same run. A long run therefore only delays the next look, finish and Studio Check, by at most 80 minutes, well inside 3 hours.
- On a fast line, 60 minutes should cover the whole setup; on a slow one, the next quiet run carries on.

### Waiters

What was found:

- Upkeep holds the one-run lock only around Studio Check, never through the chore. So `run-lock.js` waitForRun (Uninstall) and the setup engine take it at once.
- The take-over writes busy.js's updating marker before it waits for idle (`take-over.js` waitForQuiet with `first`). `upkeepAtWork` is false during the chore, since there is no note and no run lock.
- The window's update writes the marker every 30 s while it waits (Updates.swift markDue). `updatingWhy` reads that marker.
- `FINISH_STALL_MS` and the windowless update's 10-minute idle wait run inside upkeep's own run, so they can't meet the chore.

With `goOn`'s run-lock and marker checks, every waiter finds the Mac idle within one stage (at most 20 min) plus about 10 s. That is inside every 30-minute wait (RUN_LOCK_LIMIT_MS, TAKE_OVER_LIMIT_MS, updateMarkLimit), as today.

### Power and keeping awake

- Nothing in Studio reads power today. `caffeinate -i -w <pid>` holds off idle sleep on battery too, until upkeep's run ends.
- **Rule (my call):** a further stage starts only on AC power, read from `/usr/bin/pmset -g ps` ("Now drawing from 'AC Power'"). Anything else, or a read that fails, counts as no AC. The first stage of a run keeps today's rule, so a laptop on battery still gets set up one stage per run.
- `caffeinate` is started once per run: by the first stage's `quietStep` (its default `keepAwake`). Later stages get a `keepAwake` that does nothing, since the first one holds until the run ends.

### Status line (folded in)

`reelkit status` on a laptop whose BRIMM Video holds the kit zip, with no install result, Reel Kit not ready and no chore under way, now says the kit sets itself up while the Mac is quiet and nothing is needed from her. Today it says "none" and asks for a download.

## Outside this change (found while looking)

Setup's `installWhenIdle` (`tool/setup/install.js`, 5 tries 30 s apart) gives up sooner than one stage of 20 minutes. That is true today, and this change doesn't touch it.

## Left to the builder

- The names of the new constants and functions.
- The status line's exact words. It must be one fixed line with the version, and no path.
