# Handoff: finishing the library window's step L3

Written 19 December 2026, when work stopped to save credits. L3 is built and reviewed. What is left is approval, merging and one release.

## For Jason: how to pick this up

1. Answer the [words page](https://claude.ai/artifact/6pfPQMEACcxdNhY84kPPPB): 25 lines and 8 decisions, for L3a and L3b together. This costs no credits.
2. Wait until after Tuesday 22 December, 6 pm Eastern, if you can. The weekly limit resets then, and work before it comes out of your extra credits (117 left on 19 December).
3. Open a new Claude Code session in `brimm-video-studio` on the Mac Studio, not the MacBook: the work is saved only on the Mac Studio. A new session costs less per message than the long one. Paste this:

```text
Read "/Users/jasonogden/Claude Code/brimm-video-studio/.claude/worktrees/library-l3b/docs/handoffs/2026-12-19-library-l3-finish.md" and carry on from it. My answers are saved on the words page. Finish L3 only, as cheaply as you can: no new features, no workflows, no extra review rounds. Check my usage before each step, and ask me before anything is pushed, merged or released.
```

**What you will be asked for:** a yes to merge L3a, a yes to merge L3b, a yes to the release (with the lock pass done or skipped), a yes to update the Mac Studio, and a yes to promote the release. The yes to open each pull request is on the words page. Last, you give your Dropbox word yourself.

## Where it stands

**22 December 2026:** steps 1 to 3 are done: L3a (#119) and L3b (#120) are merged, each with its BRIMM Ops change (#79, #80). Of step 4, the Mac Studio is pulled to `8cb2c95f`, Sallie's folder is re-written, and the Dropbox word is on the By-Hand List. Release 1.7.0 (build 13) is out and promoted, and the releases backup refreshed. His Dropbox word was given the same evening, good until 2027-03-22, so nothing of L3 is left. The table and list below are as of 19 December.

| Part | What it does | Branch | Commit | Tests |
|---|---|---|---|---|
| L3a | Copies each recording, sessions too, into Dropbox's Original files as soon as it is taken in | `claude/library-l3a` | `380162e1` | 10,815 pass |
| L3b | Makes a small picture (a poster) for each video that isn't a session, and shows it in the library window | `claude/library-l3b`, on top of L3a | the branch's newest commit; its code is `5a9f8102` | 10,904 pass |

- Both branches are committed, and neither is pushed. They exist only on the Mac Studio, so don't delete their worktrees.
- `main` and the live checkout are at `afced842`. Version 1.6.0 (build 12) is the release in use.
- No launch agent and no BRIMM Ops contract file changed.
- Posters and uploads have been tested only on made-up files, never in the real Dropbox.
- The last five poster fixes (`5a9f8102`) have tests, but no second reviewer has read them.

## His answers (read 22 Dec 2026, 8:52 am Eastern, from the words page)

- **Every line approved as written:** `dropbox` 0-16, `rules` 0-4 and `posters` 0-2. Nothing to change.
- `pr`: Yes, push and open it. `ops`: Yes, open it. `l3bpr`: Yes, push and open it. Each is his yes to that push and pull request only; every merge is a separate yes.
- `matched`: Keep it online-only. `cleared`: Yes, the same rule. `posterconflict`: Yes, delete them. These keep the code as it is.
- `giveline`: Add that line. This is one code change, test first, in `give` in `tool/dropbox-word.js` on L3a's branch. The new line, approved by this answer, is "Written, but a conflicted copy in BRIMM Video/.studio-checks keeps it from counting. Remove that copy and give it again." It also goes in `library-words.json`.
- `postermatch` was **not answered**. Ask him once: "Give no poster to a video whose words matched a session?" Keep the code as it is (no poster) unless he says otherwise.

Step 1 below is done in the sense that his answers are read: start at "Change L3a's words", which here means only the `giveline` line and the approvals in `library-words.json` and `decisions.md`.

**22 Dec, evening:** steps 1 and 2 are done. L3a is merged (#119, 4915dcde) with brimm-operations #79. L3b is rebased onto main; step 3 goes on from its pull requests.

## For Claude: the steps left

Worktrees are under `/Users/jasonogden/Claude Code/brimm-video-studio/.claude/worktrees/`: `library-l3` (L3a) and `library-l3b` (L3b). The full plan is `docs/superpowers/plans/2026-12-18-library-window-l3.md` in `library-l3b`, Tasks 10, 16 and 17. Read only those tasks. Claude's calls 1-17 and their reasons are in `docs/memory/decisions.md`, under "Library L3a" and "Library L3b".

### 1. Carry out his answers

Read collections `decisions` and `sections` of artifact `2f254e8e-3a1a-47bd-9967-50e1fa08ab5e`. In `sections`, `ok` lists the approved lines by number from 0, and `change` holds his new wording. A line in neither is not approved: ask him.

- **L3a:** sections `dropbox` (17 lines) and `rules` (5); decisions `pr`, `ops`, `matched`, `cleared`, `giveline`.
- **L3b:** section `posters` (3 lines); decisions `l3bpr`, `postermatch`, `posterconflict`.

Change L3a's words on L3a's branch. In `tool/tests/fixtures/library-words.json`, move L3a's lines out of `pending` and date `status`. "Poster" is added to `pending` on L3b's branch. Record his approvals in `decisions.md`.

Four answers change code, test first:

| Answer | Where to change it |
|---|---|
| `giveline`: "Add that line" | `give` in `tool/dropbox-word.js` |
| `matched`: "Only sessions…", or `cleared`: "No…" | `keepOthersOnline`, and what decides a session there (L3a) |
| `postermatch`: "Give it a poster" | `noSessionSeen` and `posterGated` in `tool/posters.js` (L3b) |
| `posterconflict`: "Leave them for me" | `dropPosterFiles` and `sweepPosters` in `tool/posters.js` (L3b) |

### 2. L3a's pull requests

1. Run the whole suite once.
2. On his yes (`pr`), push `claude/library-l3a` and open its pull request. Plan Task 10 Step 6 lists what it must say.
3. On his yes (`ops`), make the BRIMM Ops change in a worktree of `~/Claude Code/BRIMM operations`, on a new branch `claude/originals-at-import`: `docs/guide/brimm-ops-guide.html:547` and `:555`, and `app/tests/guide-card.test.js:59`. The words are the last two lines of section `rules`.
4. Merge the two together, never one alone, on his separate yes.

### 3. L3b's pull requests

1. Rebase only L3b's own commits: `git rebase --onto origin/main 380162e1 claude/library-l3b`. Expect conflicts in `library-words.json`, `decisions.md` and `progress.md`.
2. Follow plan Task 16 Step 1 for `library-words.json` and the three tests that pin it. If his word "Poster" is approved, empty `pending` too.
3. Run the whole suite once. The release lock check should name only `tool/where.js`.
4. On his yes (`l3bpr`), push and open it. Plan Task 16 Step 5 lists what it must say. Add one known limit: one video whose record can't be read stops every new poster on that Mac, and the log says "Posters wait: …".
5. Make the second BRIMM Ops change on a new branch `claude/posters`: `:555` gains the poster. Merge the two together on his yes.

### 4. The release

1. Pull the live checkout to `origin/main` while it is idle, on his yes, through the Terminal panel, and re-write Sallie's folder, since her skill changed.
2. Run one release for both parts with `tool/studio-app/ship.sh`, in the background, and never stop it. First say what `--print` shows. It needs his lock pass or `--lock-checked`.
3. Refresh the backup of the releases folder, and again after promoting (memory `jason-backups-dropbox`). Promote on his yes.
4. Add his Dropbox word to the By-Hand List artifact. He turns Dropbox's AI features off, checks who can open BRIMM Video, then runs this himself. Claude never runs it:

```bash
cd ~/"Claude Code/brimm-video-studio" && node tool/dropbox-word.js give --ai-off --only-sallie-and-jason
```

Once the release is in, no recording is uploaded and no poster is made on any Mac until he gives it, so ask for it the same day. It lasts 90 days.

## Keeping the cost down

- Make edits in the main session, or with one Sonnet agent. Run one suite per branch, plus one after any code change.
- Approved wording needs no new review. Start nothing new, L4 included.
- Stop cleanly after any step, and update this file or `docs/memory/progress.md`.
- A test that fails in `guard`, `reel-kit-worker`, `reel-kit-hf`, `studio-app-pdf` or the Dropbox disk-space tests may only be load: run that file alone before looking further.

## Not part of this, for later

- **His MacBook:** it runs build 12, but its report of 19 December, 9:30 am, still says Claude Code is signed out and the HyperFrames brand kit is behind. He signs in with `claude auth login`, looks at the kit, then runs the health check. Why it skipped builds 11 and 12 by itself is not known.
- **A privacy gap older than L3:** if Dropbox leaves a conflicted copy of a video's record, and that copy says it is a session, the library still shows the video's name.
- **A small wait:** handing off a video can hold up a waiting import by up to a minute while its poster is made.
- **Still open:** GitHub's tests on a Mac ([pull request 109](https://github.com/jogden12/brimm-video-studio/pull/109)), L4, and phase 3 of BVS Client, which has its own session.
