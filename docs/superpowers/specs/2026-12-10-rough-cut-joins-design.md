# Rough-cut joins: cut in gaps, keep some quiet, catch restarts

Approved by Jason in chat on 2026-12-10 ("Yes, all three"), after a listening test.

## Why

Jason found Sallie's cuts worse than he wanted: repeated words or syllables, and too much silence cut. A measurement on the
recording of 22 October ("Why sales grow but cash stays tight", 25 minutes, raw with retakes) found:

- The HyperFrames edit kept only 0.00 to 0.16 s of quiet at a join, and cut while she was still speaking at five places.
- The edit left a 0.15 s piece of the recording between two cuts at seven places; two are as loud as her speech and play as a
  stray syllable.
- Studio's own pause detection, a fixed -35 dB, sits 2 dB below the recording's median 20 ms frame: 291 of its 334 "pauses" hold
  soft speech. The noise floor was -57 to -73 dB, the median -33 dB.
- whisper, as the import runs it, wrote no "um" and one repeated word in 25 minutes. Greedy decoding with no carried context
  (`-bs 1 -bo 1 -mc 0`) and a hint written with stumbles wrote two restarts the current run dropped (7:46, 9:09), in the same
  time (about 75 s). The hint alone changed nothing.

In the listening test Jason preferred, at all 7 places, a version that ends each cut in a gap between words, leaves out the
short pieces, keeps up to 0.25 s of quiet on each side, and fades each join over 10 ms.

## Goals

1. **Joins in HyperFrames.** Each cut Studio suggests (`brimm/cut-suggestions.json`, and any cut Studio itself writes into the
   project) starts and ends in a gap between words, found from the sound's loudness, not the transcriber's word times. The
   project notes give the app's agent the rules the test chose: cut only in a gap between words, keep about 0.25 s of quiet at
   a join, never leave a piece shorter than half a second between two cuts, fade each join. A check reads the edit's
   `index.html` and names any join that cuts while she is speaking and any piece of the recording under half a second between
   two cuts. The hand-off says what the check found, as a note; it does not stop the hand-off.
2. **Studio's rough cut.** The quiet kept beside a cut (`KEPT_SIDE`) goes from 0.2 to 0.3 s, and a long pause becomes 0.6 s
   (was 0.4). The cut plan's edges are moved into gaps by the same measure. Pause detection takes its level from the
   recording: the median 20 ms frame less 12 dB, held between -55 and -35 dB.
3. **Restarts in the transcript.** The import's word pass runs whisper greedy with no carried context and a hint written with
   stumbles, so a restart is written down and becomes a phrase of its own.

## Non-goals and constraints

- The hand-off file and its fixtures do not change (`handoff-v2.js`, `handoff.js`, `tool/tests/fixtures/`).
- `tool/lib.js`, `tool/run.js` and `tool/shared/` are copies from brimm-operations and do not change. The import passes its own
  prompt to `whisperArgs`.
- The final transcript of the hand-off (`final-transcript.js`) and the health pipeline keep today's whisper arguments.
- No new packages and nothing installed. Loudness is read from the import's own 16 kHz mono WAV in plain JavaScript.
- No cut is made inside a phrase by the rules: the tests that keep a word said twice for emphasis stay.
- A failing test first for each change. No test runs the real whisper, ffmpeg, `claude` or HyperFrames.
- Words Sallie sees (the hand-off note, the project notes) follow the guide rule: if a step's words change, brimm-operations'
  guide changes with them. A note added to the hand-off's output is not a new step.

## Approaches considered

- **Fix only the project notes.** Cheapest, but the app's agent applies cuts its own way and the stray pieces came from it:
  notes alone can't be checked.
- **Notes, snapped suggestions and a check (chosen).** Studio gives the agent good times to start from, tells it the rules, and
  checks the result before hand-off, so a bad join is caught even when the agent ignores the notes.
- **Studio rewrites the edit's joins itself.** Most reliable, but it edits the app's project behind the agent and Sallie, which
  the project rules keep for the app.

## Left to the builder

Names of the loudness module and functions, where the check lives and how its note is worded, how far an edge may move to find
a gap (the test used up to 0.5 s back into kept speech), and the exact hint text (the test used: "Um, so, uh, I- I think the,
the thing is, um, you know, it's- it's really about cash." before the show's own prompt).
