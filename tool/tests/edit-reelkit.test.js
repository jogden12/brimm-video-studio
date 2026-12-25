// Her chat's `reelkit` words for an edit (plan Task 11): start, status "<episode>", note, go, revise and resume, and the gate for them.
// edit.js is only the wiring (the commands' bodies are reel-kit-commands.js). Every test builds the made-up episode of phase4.js in a temp
// home (tests/episodes.js setup), with Reel Kit's kit and Python laid where they would be: nothing real is run. The first half's detached
// starts are written down, each with a pid of its own; a detached half is run here, in this process, and where it runs the worker it is
// the worker's own runJob, with a scaffold that stands in for Reel Kit's new.py and the stand-in tests/stand-ins/claude-worker.mjs for
// `claude`, as tests/reel-kit-worker.test.js runs them.
import { describe, it, after } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { userInfo } from "node:os";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { HELP, editMain } from "../edit.js";
import { byReelKit, isMain, projectOnAnotherMac } from "../app.js";
import { madeInApp } from "../app-reel.js";
import { HELD, NOT_FOR_SESSION, gateFor, heldGateFor, namesNoEpisode } from "../gate.js";
import { kitDir, reelKitHome, venvPython } from "../reel-kit.js";
import { markReady, standInClaudeTmp, standInSandbox } from "./reel-kit-ready.js";
import { appChat, withEnv } from "./app-chat-env.js";
import { CLAUDE_TMP_MOST, freshClaudeTmp } from "../claude-tmp.js";
import { installLockFile, installUnfinishedFile } from "../reel-kit-install.js";
import { EDIT_SAY, FOR_CLAUDE, NOTE_MOST, notesFile, readNotes } from "../reel-kit-commands.js";
import { compositionFingerprint, entryOf, readState, writeState } from "../reel-kit-project.js";
import { RENDER_SAY } from "../reel-kit-render.js";
import { macLock, processStart, queueFile, queuedOf, stoppedLine } from "../reel-kit-worker.js";
import { pinHooks } from "../reel-kit-state.js";
import { releaseEpisodeLock, takeEpisodeLock } from "../detached.js";
import { recordFile, recordText } from "../episode.js";
import { episodeWork } from "../settings.js";
import { FOLDER, ID, reread } from "./episodes.js";
import { episode } from "./phase4.js";
import { ANSWERED, CLEARED, LEFT, RAW, SESSION, SESSION_MARK, UNANSWERED } from "./workcopy-world.js";

const STAND_IN = fileURLToPath(new URL("./stand-ins/claude-worker.mjs", import.meta.url));
const ASK = "Hi-fi, lo-fi or showcase?";
const WAITING = "This video is waiting for its answer: say what it is first.";
const LEFT_SAID = "You said to leave this video: it is not for BRIMM Video Studio. To have it read, say what it is.";
/** Nothing she reads holds a path, a flag or the name of a command. */
const PLAIN = /\/|--|\bnpx\b|\bnode\b|edit\.js|reelkit|\.json\b/;
/** What the record keeps of the recording and of the copy of 4K, as scaffold gives them (app.js fromOf and copyOf). */
const FROM = { file: "Pricing talk.mp4", bytes: 13, modified: "2026-10-14T09:00:00-05:00" };
const COPY = { bytes: 11, seconds: 7.907, fps: 30 };
const nameOf = (n) => `Pricing- what to charge- reel ${n} 3fa9c1 Reel Kit v1`;
const slugOf = (n) => `3fa9c1-reel-${n}-v1`;

const done = [];
after(() => {
  for (const t of done) t.done();
});

/** The record's entry for a Reel Kit edit of Reel `n`, as the queued job writes it. */
const entry = (n, mode = "lofi") => entryOf({ key: `reel ${n}`, name: nameOf(n), mode, version: 1, at: "2026-11-23T10:00:00-06:00", machine: "Mac Studio", fromSuggestion: n, from: FROM, workingCopy: COPY });

/** The made-up episode, answered as a raw wide recording unless `record` says otherwise, with a Reel Kit edit of each Reel of `edits`
    (n, mode, and what its studio.json says), and Reel Kit's kit and Python on this Mac. Each detached start is written down with a pid
    of its own, which runs (`alive`) until a test says it ended; this process's own pid runs too, as a detached half run here is it. */
function world({ record = {}, edits = [] } = {}) {
  const projects = edits.map(({ n, mode }) => entry(n, mode));
  const { t, found } = episode({ ...RAW, answer: { ...ANSWERED, seen: "wide, 0:23, no retakes" }, ...(projects.length ? { version: 4, app: { toolchain: "0.8.208", projects } } : {}), ...record });
  done.push(t);
  mkdirSync(join(kitDir(t.home), "pipeline"), { recursive: true });
  writeFileSync(join(kitDir(t.home), "pipeline", "new.py"), "# made up\n");
  mkdirSync(join(venvPython(t.home), ".."), { recursive: true });
  writeFileSync(venvPython(t.home), "#!/bin/sh\n");
  markReady(t.home);
  const live = new Set();
  // The stand-in for sandbox-exec, which every call on this Mac is given (reelkit lays a test's own stand-ins over it). The runs her chat
  // starts here are made-up numbers (from 50000), whose starts no `ps` can say: whatever process has such a number on this Mac is not
  // theirs (seam-1).
  t.ctx.deps.reelKit = { sandboxExec: standInSandbox(t.home), claudeTmp: standInClaudeTmp(t.home), startOf: (pid) => (live.has(pid) ? null : processStart(pid)) };
  let next = 50000;
  t.ctx.deps.start = (cmd, args) => {
    t.started.push([cmd, args]);
    live.add(next);
    return next++;
  };
  t.ctx.deps.alive = (pid) => live.has(pid) || pid === process.pid;
  const dirOf = (n) => join(episodeWork(t.home, FOLDER), nameOf(n));
  for (const { n, mode = "lofi", state = {} } of edits) {
    mkdirSync(join(dirOf(n), "storyboard"), { recursive: true });
    writeState(dirOf(n), { slug: slugOf(n), key: `reel ${n}`, mode, version: 1, title: "Know your costs", name: nameOf(n), ...state });
  }
  return { t, found, live, dirOf };
}

/** Run `reelkit <words…>` on the made-up Mac: { code, said }. `reelKit` is what a test gives in place of this Mac's own. */
/** Run `reelkit <words…>`: { code, said, forClaude }, `said` her lines and `forClaude` the lines for her chat alone (FOR_CLAUDE). */
async function reelkit(w, words, { reelKit = {}, env = {} } = {}) {
  const all = [];
  const code = await editMain(["reelkit", ...words], { ...w.t.ctx.deps, env, reelKit: { ...w.t.ctx.deps.reelKit, ...reelKit }, say: (line) => all.push(line) });
  return { code, said: all.filter((line) => !line.startsWith(FOR_CLAUDE)), forClaude: all.filter((line) => line.startsWith(FOR_CLAUDE)) };
}
/** Run any command of edit.js on the made-up Mac. */
async function on(w, ...argv) {
  const said = [];
  const code = await editMain(argv, { ...w.t.ctx.deps, say: (line) => said.push(line) });
  return { code, said };
}

/** The words of each detached half started, after `reelkit`: ["--now", folder, job, …]. */
const startedWords = (w) => w.t.started.map(([, args]) => args.slice(2));

/** A program for runJob to start as `claude`: a small script that runs the stand-in with its scenario baked in. */
function claudeOf(w, scenario = "") {
  const program = join(w.t.dir, `claude-${Math.random().toString(36).slice(2)}`);
  writeFileSync(program, `#!/bin/sh\nCLAUDE_WORKER_STANDIN='${scenario}' exec '${process.execPath}' '${STAND_IN}' "$@"\n`);
  chmodSync(program, 0o755);
  return program;
}
/** lsof finds no one holding a project open; ps is the real one. */
const run = (program, args, options) => (program === "/usr/sbin/lsof" ? { status: 1, stdout: "", stderr: "" } : spawnSync(program, args, options));
/** Wait until `test()` holds, or fail after a few seconds. */
async function until(test, what) {
  for (let i = 0; i < 800; i++) {
    if (test()) return;
    await new Promise((r) => setTimeout(r, 10));
  }
  assert.fail(`waited too long for ${what}`);
}

/** A render kept, as studio.json's renders[] records it (reel-kit-render.js renderReelKit). */
const KEPT = { name: "abc123-reel-2-v1-v1", file: "renders/abc123-reel-2-v1-v1.mp4", phone: null, at: "2026-11-23T10:00:00.000Z", fingerprint: "f" };

describe("starting an edit", () => {
  it("asks the mode in one line and starts nothing when none is given", async () => {
    const w = world();
    for (const words of [[FOLDER, "reel", "2"], [FOLDER, "reel", "1", "reel", "2"], [FOLDER, "reel", "2", "--mode", "medium"]]) {
      const r = await reelkit(w, ["start", ...words]);
      assert.deepEqual([r.code, r.said], [1, [ASK]], words.join(" "));
    }
    assert.deepEqual(w.t.started, []);
    assert.deepEqual(queuedOf(w.t.home, ID, w.t.ctx.deps.alive), []);
    // Words that are not a part are its help, and start nothing either.
    for (const words of [[FOLDER], [FOLDER, "reel"], [FOLDER, "reel", "two", "--mode", "lofi"], [FOLDER, "reel", "2", "--mode"], ["--mode", "lofi"]]) {
      const r = await reelkit(w, ["start", ...words]);
      assert.deepEqual([r.code, r.said], [2, [HELP]], words.join(" "));
    }
    assert.deepEqual(w.t.started, []);
  });

  it("starts several Reels as queued jobs, one running", async () => {
    const w = world();
    const r = await reelkit(w, ["start", FOLDER, "reel", "1", "reel", "2", "--mode", "lo-fi", "--yes"]);
    assert.equal(r.code, 0, r.said.join("\n"));
    assert.deepEqual(r.said, [
      "Reel 1 is in the queue for a lo-fi Reel Kit edit.",
      "Reel 2 is in the queue for a lo-fi Reel Kit edit.",
      EDIT_SAY.takesKept,
      "This kind of video leans to hi-fi; this is lo-fi, as you said.",
      "This Mac makes one Reel Kit edit at a time. Each goes through intake, cut, beats, build, sound and storyboard, then waits for you at its storyboard.",
      `Say "how are the Reel Kit edits going?" to follow them.`
    ]);
    for (const line of r.said) assert.doesNotMatch(line, PLAIN, line);
    // One detached job per part, each in the queue record before her chat was answered, by the pid of the run it started.
    const words = startedWords(w);
    assert.deepEqual(words.map((s) => s.slice(0, 5)), [["--now", FOLDER, "start", "reel 1", "lofi"], ["--now", FOLDER, "start", "reel 2", "lofi"]]);
    const queued = queuedOf(w.t.home, ID, w.t.ctx.deps.alive);
    assert.deepEqual(queued.map((j) => [j.key, j.mode, j.job, j.pid, j.id]), [["reel 1", "lofi", "edit", 50000, words[0][5]], ["reel 2", "lofi", "edit", 50001, words[1][5]]]);
    // So a second ask for a part waiting is refused at once, and nothing more starts.
    const again = await reelkit(w, ["start", FOLDER, "reel", "2", "--mode", "hifi", "--yes"]);
    assert.deepEqual([again.code, again.said], [1, ["Reel 2 has a Reel Kit edit waiting or being made already."]]);
    assert.equal(w.t.started.length, 2);
    const status = await reelkit(w, ["status", FOLDER]);
    assert.deepEqual(status.said, ["Reel 1 (lo-fi): waiting for its turn. Once it starts, it will take about 5 minutes.", "Reel 2 (lo-fi): waiting for its turn. Once it starts, it will take about 5 minutes."]);

    // The detached halves, run here: one worker at a time on this Mac, each project made inside the queued job, and its entry written.
    const made = [];
    const scaffold = async (ctx, make) => {
      const n = Number(make.key.slice(5));
      made.push(make.key);
      assert.deepEqual([make.mode, make.title, make.found.name, make.record.id], ["lofi", n === 1 ? "The opening" : "Know your costs", FOLDER, ID]);
      mkdirSync(join(w.dirOf(n), "work"), { recursive: true });
      writeState(w.dirOf(n), { slug: slugOf(n), key: make.key, mode: make.mode, version: 1, title: make.title, name: nameOf(n) });
      return { dir: w.dirOf(n), slug: slugOf(n), name: nameOf(n), version: 1, from: FROM, workingCopy: COPY };
    };
    const reelKit = { scaffold, claude: claudeOf(w, "wait"), run, every: 20, wait: (ms) => new Promise((done) => setTimeout(done, Math.min(ms, 20))) };
    const first = reelkit(w, words[0], { reelKit });
    await until(() => readState(w.dirOf(1))?.state === "working", "Reel 1 at work");
    mkdirSync(join(w.dirOf(2), "work"), { recursive: true });
    writeFileSync(join(w.dirOf(2), "work", "go-on"), "");
    const second = reelkit(w, words[1], { reelKit });
    await until(() => queuedOf(w.t.home, ID, w.t.ctx.deps.alive).some((j) => j.key === "reel 2" && j.pid === process.pid), "Reel 2's run taking its entry");
    await new Promise((r) => setTimeout(r, 100));
    assert.deepEqual(made, ["reel 1"], "Reel 2's project is not made while Reel 1 holds the Mac");
    assert.equal(readState(w.dirOf(2)), null);
    assert.deepEqual(queuedOf(w.t.home, ID, w.t.ctx.deps.alive).map((j) => j.key), ["reel 2"], "one entry per job");
    const meanwhile = await reelkit(w, ["status", FOLDER]);
    assert.equal(meanwhile.said.length, 3, meanwhile.said.join("\n"));
    assert.equal(meanwhile.said[0], "Reel 2 (lo-fi): waiting for its turn. Once it starts, it will take about 5 minutes.");
    assert.match(meanwhile.said[1], /^Reel 1 \(lo-fi, version 1\): being made, at (intake|cut|beats|build|sound|storyboard)\.$/);
    assert.match(meanwhile.said[2], /^Reel 1 is about 5 seconds long, so the first edit (will take about 5 minutes \(a rough guess until a lo-fi edit has been timed\)(: about \d+ minutes? left)?|usually takes about 5 minutes \(a rough guess until a lo-fi edit has been timed\)\. It's taking longer than usual: there's no need to do anything)\.$/);

    writeFileSync(join(w.dirOf(1), "work", "go-on"), "");
    const [a, b] = await Promise.all([first, second]);
    assert.deepEqual([a.code, b.code], [0, 0], [...a.said, ...b.said].join("\n"));
    assert.deepEqual(made, ["reel 1", "reel 2"]);
    // Each entry in the record, a Reel Kit edit's, with what the record checks a project by.
    const projects = reread(w.found).app.projects;
    assert.deepEqual(projects.map((p) => [p.key, p.maker, p.mode, p.version, p.name, p.state, p.fromSuggestion]), [
      ["reel 1", "reel-kit", "lofi", 1, nameOf(1), "made", 1], ["reel 2", "reel-kit", "lofi", 1, nameOf(2), "made", 2]
    ]);
    for (const p of projects) assert.deepEqual([p.from, p.workingCopy, p.on], [FROM, COPY, "Mac Studio"]);
    assert.deepEqual(queuedOf(w.t.home, ID, w.t.ctx.deps.alive), []);
    const after = await reelkit(w, ["status", FOLDER]);
    assert.deepEqual(after.said, ["Reel 1 (lo-fi, version 1): its storyboard is made: say \"show me the storyboard\" to see it.", "Reel 2 (lo-fi, version 1): its storyboard is made: say \"show me the storyboard\" to see it."]);
  });

  it("marks the Reel picked as its edit's entry is written, so a reading again or a kind corrected keeps it (final review C4)", async () => {
    const w = world();
    assert.equal(reread(w.found).reels.find((r) => r.n === 1).status, "candidate");
    assert.equal((await reelkit(w, ["start", FOLDER, "reel", "1", "--mode", "lofi", "--yes"])).code, 0);
    const [words] = startedWords(w);
    const scaffold = async (ctx, make) => {
      mkdirSync(join(w.dirOf(1), "work"), { recursive: true });
      writeState(w.dirOf(1), { slug: slugOf(1), key: make.key, mode: make.mode, version: 1, title: make.title, name: nameOf(1) });
      return { dir: w.dirOf(1), slug: slugOf(1), name: nameOf(1), version: 1, from: FROM, workingCopy: COPY };
    };
    w.live.clear();
    const ran = await reelkit(w, words, { reelKit: { scaffold, claude: claudeOf(w), run, every: 20, wait: (ms) => new Promise((done) => setTimeout(done, Math.min(ms, 20))) } });
    assert.equal(ran.code, 0, ran.said.join("\n"));
    const now = reread(w.found);
    assert.equal(now.reels.find((r) => r.n === 1).status, "picked");
    assert.deepEqual(now.reels.filter((r) => r.n !== 1).map((r) => r.status), reread(w.found).reels.filter((r) => r.n !== 1).map((r) => r.status), "only its own Reel");
    assert.deepEqual(now.app.projects.map((p) => [p.key, p.fromSuggestion]), [["reel 1", 1]]);
    // Its kind corrected: the Reel and the edit's entry stay, and the edit's reel 2 is still that Reel.
    const r = await on(w, "kind", FOLDER, "finished", "--private", "no", "--again");
    assert.equal(r.code, 0, r.said.join("\n"));
    const after = reread(w.found);
    assert.equal(after.reels.find((x) => x.n === 1)?.status, "picked");
    assert.deepEqual(after.app.projects.map((p) => [p.key, p.state]), [["reel 1", "made"]]);
  });

  it("passes startWhy whether the video is held as a session and the main video's title", async () => {
    // The main video of an upright recording, titled with a double quote: Reel Kit's new.py can't take it, so nothing is queued. Its title
    // is the video's name, so her line asks for the name again.
    const w = world({ record: { answer: { ...ANSWERED, seen: "upright, 0:40" }, name: { text: 'Pricing: "what" to charge', placeholder: false } } });
    const r = await reelkit(w, ["start", FOLDER, "main", "--mode", "showcase", "--yes"]);
    assert.deepEqual([r.code, r.said], [1, ['This video\'s name can\'t hold a double quote, a backslash or a new line for Reel Kit. Say "call it", then the name without them, and ask for the edit again.']]);
    assert.deepEqual(w.t.started, []);
    // Held as a session (one of its other versions is a session not cleared): the gate refuses it, in HELD's words, before startWhy.
    assert.equal(heldGateFor("reelkit", ["start", FOLDER, "main", "--mode", "showcase"]), HELD);
    for (const words of [["install", "/a/download"], ["status"], ["style"]]) assert.equal(heldGateFor("reelkit", words), "", words.join(" "));
  });

  it("says why a start that made no project did not start, until the next start of that part", async () => {
    const w = world();
    const r = await reelkit(w, ["start", FOLDER, "reel", "2", "--mode", "hifi", "--yes"]);
    assert.equal(r.code, 0);
    const [words] = startedWords(w);
    const ran = await reelkit(w, words, { reelKit: { scaffold: async () => ({ why: "Reel Kit could not start this edit: ask Jason." }), claude: claudeOf(w), run } });
    assert.equal(ran.code, 1);
    w.live.clear();
    const status = await reelkit(w, ["status", FOLDER]);
    assert.deepEqual(status.said, ["Reel 2: its Reel Kit edit didn't start. Reel Kit could not start this edit: ask Jason."]);
    await reelkit(w, ["start", FOLDER, "reel", "2", "--mode", "hifi", "--yes"]);
    w.live.clear();
    assert.deepEqual((await reelkit(w, ["status", FOLDER])).said, [EDIT_SAY.none]);
  });

  it("refuses a start on a Mac without Reel Kit, in one line", async () => {
    const w = world();
    rmSync(venvPython(w.t.home));
    const r = await reelkit(w, ["start", FOLDER, "reel", "2", "--mode", "hifi", "--yes"]);
    assert.deepEqual([r.code, r.said, w.t.started], [1, ["Reel Kit isn't set up on this Mac yet: ask Jason."], []]);
  });
});

describe("final review B1: a start only on Reel Kit set up as the pin says", () => {
  it("refuses a start with the pin's kit beside an old venv and check, after a killed install, and while one runs", async () => {
    const w = world();
    const rkh = reelKitHome(w.t.home);
    writeFileSync(join(rkh, ".setup-version"), "1.1.0\n");
    let r = await reelkit(w, ["start", FOLDER, "reel", "2", "--mode", "hifi", "--yes"]);
    assert.deepEqual([r.code, r.said, w.t.started], [1, [EDIT_SAY.notSetUp], []], "the check was of the old version");
    markReady(w.t.home);
    writeFileSync(installUnfinishedFile(w.t.home), "1.2.0\n");
    r = await reelkit(w, ["start", FOLDER, "reel", "2", "--mode", "hifi", "--yes"]);
    assert.deepEqual([r.code, r.said, w.t.started], [1, [EDIT_SAY.notSetUp], []], "an install was killed half way");
    rmSync(installUnfinishedFile(w.t.home));
    assert.ok(takeEpisodeLock(installLockFile(w.t.home), "reelkit install", () => false).taken);
    r = await reelkit(w, ["start", FOLDER, "reel", "2", "--mode", "hifi", "--yes"]);
    assert.deepEqual([r.code, r.said, w.t.started], [1, [EDIT_SAY.settingUp], []], "an install runs");
    assert.doesNotMatch(EDIT_SAY.settingUp, /\/|--|reelkit|\.json/);
  });
});

describe("following an edit", () => {
  it("gives her chat each made edit's id on a line of its own, after its line, never in her words (final review C7)", async () => {
    const w = world({ edits: [{ n: 2, state: { state: "storyboard", step: "storyboard" } }, { n: 1, state: { state: "ready", step: "ready" } }] });
    const all = [];
    assert.equal(await editMain(["reelkit", "status", FOLDER], { ...w.t.ctx.deps, say: (line) => all.push(line) }), 0);
    const at = (n) => all.findIndex((line) => line.startsWith(`Reel ${n} (`));
    for (const n of [1, 2]) assert.equal(all[at(n) + 1], `${FOR_CLAUDE}${slugOf(n)}`, all.join("\n"));
    assert.equal(all.filter((line) => line.startsWith(FOR_CLAUDE)).length, 2);
    for (const line of all.filter((l) => !l.startsWith(FOR_CLAUDE))) assert.ok(!line.includes(slugOf(1)) && !line.includes(slugOf(2)), line);
  });

  it("prints NEEDS in Reel Kit's words and opens the folder for them once the edit waits for her", async () => {
    const needs = [{ beat: "p06", text: "NEEDS: a screen recording of the pricing page, 5 seconds, no cursor." }, { beat: "p09", text: "NEEDS: five seconds of the empty room." }];
    const w = world({ edits: [{ n: 2, mode: "hifi", state: { state: "working", job: "edit", step: "beats", pid: process.pid, needs, minutesLeft: 7 } }, { n: 1, mode: "lofi", state: { state: "storyboard", step: "storyboard", needs: [needs[1]] } }] });
    const r = await reelkit(w, ["status", FOLDER]);
    assert.equal(r.code, 0);
    // While its worker may be at work (V4), its from-you/ is neither made nor opened, as the worker can write the project: where it is, is
    // said instead.
    const place = join(w.dirOf(2), "from-you");
    assert.deepEqual(r.said, [
      "Reel 2 (hi-fi, version 1): being made, at beats.",
      "Reel 2 is about 10 seconds long, so the first edit will take about 10 minutes.",
      `  p06: ${needs[0].text}`,
      `  p09: ${needs[1].text}`,
      EDIT_SAY.busyFolder,
      "Reel 1 (lo-fi, version 1): its storyboard is made: say \"show me the storyboard\" to see it.",
      `  p09: ${needs[1].text}`,
      "Drop it in the folder that just opened."
    ]);
    for (const line of r.said.filter((l) => !l.startsWith("  "))) assert.doesNotMatch(line, PLAIN, line);
    assert.ok(!existsSync(place), "nothing made in a project its worker can write");
    // The waiting edit's own from-you/ folder, made and opened in Finder: never the drop folder.
    assert.deepEqual(w.t.opened, [["Finder", join(realpathSync(w.dirOf(1)), "from-you")]]);
    assert.ok(lstatSync(join(w.dirOf(1), "from-you")).isDirectory());
    // A from-you that is a link is not opened when she asks for it: nothing is put through it.
    rmSync(join(w.dirOf(1), "from-you"), { recursive: true });
    symlinkSync(w.t.dir, join(w.dirOf(1), "from-you"));
    const again = await reelkit(w, ["folder", FOLDER, slugOf(1)]);
    assert.equal(again.said.at(-1), "The folder for it couldn't be opened: ask Jason.");
    assert.equal(w.t.opened.length, 1);
    // Nor is one that is a link to nothing (mkdir would not follow it, and it is no folder of the project's own).
    rmSync(join(w.dirOf(1), "from-you"));
    symlinkSync(join(w.t.dir, "none such"), join(w.dirOf(1), "from-you"));
    assert.equal((await reelkit(w, ["folder", FOLDER, slugOf(1)])).said.at(-1), "The folder for it couldn't be opened: ask Jason.");
    assert.ok(!existsSync(join(w.t.dir, "none such")));
    assert.equal(w.t.opened.length, 1);
  });

  it("opens the folder once for an edit's needs, then only says it, until a new need comes or she asks for it (RK7)", async () => {
    const room = { beat: "p09", text: "NEEDS: five seconds of the empty room." };
    const w = world({ edits: [{ n: 1, mode: "lofi", state: { state: "storyboard", step: "storyboard", needs: [room] } }] });
    const folder = ["Finder", join(realpathSync(w.dirOf(1)), "from-you")];
    let r = await reelkit(w, ["status", FOLDER]);
    assert.equal(r.said.at(-1), EDIT_SAY.dropIt);
    assert.deepEqual(w.t.opened, [folder]);
    // Every later "how are the Reel Kit edits going?" names the folder and opens nothing.
    for (let i = 0; i < 2; i++) {
      r = await reelkit(w, ["status", FOLDER]);
      assert.deepEqual(r.said.slice(-2), [`  p09: ${room.text}`, EDIT_SAY.openedBefore]);
      assert.equal(w.t.opened.length, 1);
    }
    assert.doesNotMatch(EDIT_SAY.openedBefore, PLAIN);
    // A need it hasn't opened for opens it again, once.
    const screen = { beat: "p06", text: "NEEDS: a screen recording of the pricing page, 5 seconds, no cursor." };
    writeState(w.dirOf(1), { ...readState(w.dirOf(1)), needs: [screen, room] });
    assert.equal((await reelkit(w, ["status", FOLDER])).said.at(-1), EDIT_SAY.dropIt);
    assert.equal((await reelkit(w, ["status", FOLDER])).said.at(-1), EDIT_SAY.openedBefore);
    assert.equal(w.t.opened.length, 2);
    // She asks for it: it opens, whenever.
    r = await reelkit(w, ["folder", FOLDER, slugOf(1)]);
    assert.deepEqual([r.code, r.said], [0, [EDIT_SAY.dropIt]]);
    assert.deepEqual(w.t.opened, [folder, folder, folder]);
    assert.deepEqual((await reelkit(w, ["folder", FOLDER, "nope"])).said, [EDIT_SAY.noSuchEdit]);
  });

  it("says the folder isn't opened while the edit is queued or being made, even for needs it opened for before (review of #92)", async () => {
    const room = { beat: "p09", text: "NEEDS: five seconds of the empty room." };
    const w = world({ edits: [{ n: 1, mode: "lofi", state: { state: "storyboard", step: "storyboard", needs: [room] } }] });
    assert.equal((await reelkit(w, ["status", FOLDER])).said.at(-1), EDIT_SAY.dropIt);
    // A revise keeps the needs it had (the worker's resume carries them): while it waits or runs, the folder is neither named as opened nor opened.
    for (const busy of [{ state: "working", job: "revise", step: "beats", pid: process.pid }, { state: "queued", job: "revise", pid: process.pid }]) {
      writeState(w.dirOf(1), { ...readState(w.dirOf(1)), ...busy, needs: [room] });
      const r = await reelkit(w, ["status", FOLDER]);
      assert.ok(r.said.includes(EDIT_SAY.busyFolder), `${busy.state}: ${r.said.join(" | ")}`);
      assert.ok(!r.said.includes(EDIT_SAY.openedBefore), busy.state);
      assert.equal(w.t.opened.length, 1);
    }
  });

  it("never names a folder that is a link as opened, whether it opened for those needs before or not (review of #92)", async () => {
    const room = { beat: "p09", text: "NEEDS: five seconds of the empty room." };
    const w = world({ edits: [{ n: 1, mode: "lofi", state: { state: "storyboard", step: "storyboard", needs: [room] } }] });
    assert.equal((await reelkit(w, ["status", FOLDER])).said.at(-1), EDIT_SAY.dropIt);
    rmSync(join(w.dirOf(1), "from-you"), { recursive: true });
    symlinkSync(w.t.dir, join(w.dirOf(1), "from-you"));
    assert.equal((await reelkit(w, ["status", FOLDER])).said.at(-1), EDIT_SAY.noFolder, "a need it opened for");
    const screen = { beat: "p06", text: "NEEDS: a screen recording of the pricing page, 5 seconds, no cursor." };
    writeState(w.dirOf(1), { ...readState(w.dirOf(1)), needs: [screen, room] });
    assert.equal((await reelkit(w, ["status", FOLDER])).said.at(-1), EDIT_SAY.noFolder, "a need it hasn't opened for");
    assert.equal(w.t.opened.length, 1);
    // A folder taken away since is made and opened again.
    rmSync(join(w.dirOf(1), "from-you"));
    writeState(w.dirOf(1), { ...readState(w.dirOf(1)), needs: [room] });
    assert.equal((await reelkit(w, ["status", FOLDER])).said.at(-1), EDIT_SAY.dropIt);
    assert.equal(w.t.opened.length, 2);
  });

  it("prints the cutout's NEEDS line and opens no folder for it alone: there is nothing to send (cutout-serve-1)", async () => {
    const { CUTOUT_LEFT_OUT } = await import("../reel-kit-worker-tools.js");
    const cutout = { beat: "p01", text: CUTOUT_LEFT_OUT.missing };
    const room = { beat: "p09", text: "NEEDS: five seconds of the empty room." };
    const made = { state: "storyboard", step: "storyboard" };
    const w = world({ edits: [{ n: 2, mode: "hifi", state: { ...made, needs: [cutout, room] } }, { n: 1, mode: "lofi", state: { ...made, needs: [{ beat: "p01", text: CUTOUT_LEFT_OUT.unfinished }] } }] });
    const r = await reelkit(w, ["status", FOLDER]);
    assert.equal(r.code, 0);
    assert.deepEqual(r.said, [
      "Reel 2 (hi-fi, version 1): its storyboard is made: say \"show me the storyboard\" to see it.",
      `  p01: ${cutout.text}`,
      `  p09: ${room.text}`,
      "Drop it in the folder that just opened.",
      "Reel 1 (lo-fi, version 1): its storyboard is made: say \"show me the storyboard\" to see it.",
      `  p01: ${CUTOUT_LEFT_OUT.unfinished}`
    ]);
    // A folder for what she has to send, and none for the cutout's line alone.
    assert.deepEqual(w.t.opened, [["Finder", join(realpathSync(w.dirOf(2)), "from-you")]]);
    assert.ok(!existsSync(join(w.dirOf(1), "from-you")));
  });

  it("makes from-you in the project itself, never through a link put at the project's path (V4)", async () => {
    const needs = [{ beat: "p09", text: "NEEDS: five seconds of the empty room." }];
    const w = world({ edits: [{ n: 1, mode: "lofi", state: { state: "storyboard", step: "storyboard", needs } }] });
    const dir = w.dirOf(1);
    const hers = join(w.t.dir, "her folder");
    mkdirSync(hers);
    // Between the pin's check and what it does, the project moved away and a link to her folder put at its path.
    pinHooks.afterCheck = (full) => {
      if (full !== dir || !new Error().stack.includes("openFromYou")) return;
      renameSync(dir, `${dir} away`);
      symlinkSync(hers, dir);
    };
    let r;
    try {
      r = await reelkit(w, ["status", FOLDER]);
    } finally {
      pinHooks.afterCheck = null;
    }
    assert.equal(r.said.at(-1), "Drop it in the folder that just opened.");
    assert.deepEqual(readdirSync(hers), [], "nothing made in her folder");
    assert.ok(lstatSync(join(`${dir} away`, "from-you")).isDirectory(), "the project's own from-you is made");
    assert.deepEqual(w.t.opened, [["Finder", join(realpathSync(`${dir} away`), "from-you")]], "and Finder opened on it, not through the link");
  });

  it("says each state in her words, a stopped one with the phrase that carries it on", async () => {
    const w = world({ edits: [{ n: 1, state: { state: "working", step: "cut", pid: 4242 } }, { n: 2, state: { state: "ready" } }] });
    // Ready as finalize leaves it: its edit.py, and its fingerprint recorded (Task 14: status says why a render would refuse it).
    writeFileSync(join(w.dirOf(2), "edit.py"), `TITLE = "Know your costs"\n`);
    writeState(w.dirOf(2), { ...readState(w.dirOf(2)), fingerprint: compositionFingerprint(w.dirOf(2)) });
    const r = await reelkit(w, ["status", FOLDER]);
    assert.deepEqual(r.said, [
      `Reel 1 (lo-fi, version 1): This edit stopped at cut before it was done. Say "carry on" and it picks up from there.`,
      "Reel 2 (lo-fi, version 1): it is built and ready to render."
    ]);
    const none = world();
    assert.deepEqual((await reelkit(none, ["status", FOLDER])).said, ["This video has no Reel Kit edits yet."]);
  });
});

describe("her notes", () => {
  it("writes a note as Reel Kit's {beat, text, at}", async () => {
    const w = world({ edits: [{ n: 2, state: { state: "storyboard", step: "storyboard" } }] });
    const said = 'Make the title bigger, and "punchier".\nThen cut the pause.';
    const r = await reelkit(w, ["note", FOLDER, slugOf(2), "p06", said]);
    assert.deepEqual([r.code, r.said], [0, ["Noted, on beat p06.", `When your notes are all in, say "make the changes", or "go" when it's right.`]]);
    const at = new Date(w.t.now()).toISOString();
    assert.deepEqual(JSON.parse(readFileSync(notesFile(w.dirOf(2)), "utf8")), [{ beat: "p06", text: said, at }]);
    await reelkit(w, ["note", FOLDER, slugOf(2), "all", "Shorter overall."]);
    assert.deepEqual(JSON.parse(readFileSync(notesFile(w.dirOf(2)), "utf8")), [{ beat: "p06", text: said, at }, { beat: "all", text: "Shorter overall.", at }]);
    // Refused, with the notes as they were: a beat that is not one, an empty note, one over 4,000 characters, an edit that isn't there.
    const before = readFileSync(notesFile(w.dirOf(2)), "utf8");
    for (const [words, line] of [
      [[slugOf(2), "6", "x"], EDIT_SAY.beat], [[slugOf(2), "p6x", "x"], EDIT_SAY.beat], [[slugOf(2), "p06", "  "], EDIT_SAY.empty],
      [[slugOf(2), "p06", "x".repeat(NOTE_MOST + 1)], EDIT_SAY.tooLong], [[slugOf(1), "p06", "x"], EDIT_SAY.noSuchEdit], [["3fa9c1-main-v1", "p06", "x"], EDIT_SAY.noSuchEdit]
    ]) {
      const refused = await reelkit(w, ["note", FOLDER, ...words]);
      assert.deepEqual([refused.code, refused.said], [1, [line]], words.join(" "));
    }
    assert.equal((await reelkit(w, ["note", FOLDER, slugOf(2), "p06", "x".repeat(NOTE_MOST)])).code, 0, "4,000 characters is a note");
    assert.equal(JSON.parse(readFileSync(notesFile(w.dirOf(2)), "utf8")).length, 3);
    assert.notEqual(before, "");
    // Notes that can't be read whole are never written over.
    writeFileSync(notesFile(w.dirOf(2)), "not JSON");
    const unread = await reelkit(w, ["note", FOLDER, slugOf(2), "p06", "x"]);
    assert.deepEqual([unread.code, unread.said], [1, [EDIT_SAY.notesUnread]]);
    assert.equal(readFileSync(notesFile(w.dirOf(2)), "utf8"), "not JSON");
    assert.equal((await reelkit(w, ["note", FOLDER, slugOf(2), "p06"])).code, 2);
    assert.deepEqual(w.t.started, [], "a note starts nothing");
  });
});

describe("her notes are written and read in the project itself", () => {
  it("never writes a note, or reads one, through a link at the project's path or in place of its storyboard folder", async () => {
    const w = world({ edits: [{ n: 2, state: { state: "storyboard", step: "storyboard" } }] });
    const dir = w.dirOf(2);
    const hers = join(w.t.dir, "her folder");
    mkdirSync(join(hers, "storyboard"), { recursive: true });
    const theirs = JSON.stringify([{ beat: "all", text: "go", at: "2026-11-01T00:00:00.000Z" }]);
    writeFileSync(join(hers, "storyboard", "notes.json"), theirs);
    // Its storyboard folder a link to another folder's: nothing is added there, and what is there is not read as this edit's notes.
    rmSync(join(dir, "storyboard"), { recursive: true });
    symlinkSync(join(hers, "storyboard"), join(dir, "storyboard"));
    assert.equal(readNotes(dir), null);
    const refused = await reelkit(w, ["note", FOLDER, slugOf(2), "p06", "x"]);
    assert.deepEqual([refused.code, refused.said], [1, [EDIT_SAY.notesUnread]]);
    assert.equal(readFileSync(join(hers, "storyboard", "notes.json"), "utf8"), theirs);
    assert.deepEqual(readdirSync(join(hers, "storyboard")), ["notes.json"]);
    // The project's own path a link to that folder: the same.
    rmSync(join(dir, "storyboard"));
    renameSync(dir, `${dir} away`);
    symlinkSync(hers, dir);
    assert.equal(readNotes(dir), null);
    assert.equal((await reelkit(w, ["note", FOLDER, slugOf(2), "p06", "x"])).code, 1);
    assert.equal(readFileSync(join(hers, "storyboard", "notes.json"), "utf8"), theirs);
    assert.deepEqual(readdirSync(hers), ["storyboard"]);
  });
});

describe("the gate", () => {
  const WORDS = [
    ["start", FOLDER, "reel", "2", "--mode", "lofi"], ["status", FOLDER], ["note", FOLDER, slugOf(2), "p01", "x"], ["go", FOLDER, slugOf(2)],
    ["revise", FOLDER, slugOf(2)], ["resume", FOLDER, slugOf(2)], ["--now", FOLDER, "start", "reel 2", "lofi", "q1"], ["--now", FOLDER, "finalize", slugOf(2)],
    ["render", FOLDER, slugOf(2)], ["--now", FOLDER, "render", slugOf(2)]
  ];
  it("refuses every reelkit word for a session and an unanswered video", async () => {
    const cleared = { ...SESSION, session: { ...SESSION.session, cleared: CLEARED } };
    for (const [record, line] of [[UNANSWERED, WAITING], [LEFT, LEFT_SAID], [SESSION, NOT_FOR_SESSION], [cleared, NOT_FOR_SESSION]]) {
      const w = world({ record });
      const before = reread(w.found).rev;
      for (const words of WORDS) {
        const r = await reelkit(w, words);
        assert.deepEqual([r.code, r.said], [1, [line]], `${record.label ?? record.kind}: ${words.join(" ")}`);
      }
      assert.deepEqual([w.t.started, w.t.opened, reread(w.found).rev], [[], [], before]);
      // Her Reel Kit setup and her style name no episode: the gate is never asked of them.
      for (const words of [["install", "/a/download"], ["--now", "install", "/a/download"], ["status"], ["style"]]) assert.equal(gateFor("reelkit", record, {}, words), "", words.join(" "));
    }
  });

  it("names no episode only for install, status alone and style", () => {
    for (const words of [["install", "/a"], ["--now", "install", "/a"], ["status"], ["style"], ["style", "show"]]) assert.equal(namesNoEpisode("reelkit", words), true, words.join(" "));
    for (const words of [[], ["status", FOLDER], ["--now", "status"], ["--now", FOLDER, "start"], ["start", FOLDER], ["note"], ["go"], ["revise"], ["resume"]]) assert.equal(namesNoEpisode("reelkit", words), false, words.join(" "));
    assert.equal(namesNoEpisode("episodes", ["anything"]), true);
    assert.equal(namesNoEpisode("app", []), false);
    // An answered video goes on to the command, which says what it makes of it.
    assert.equal(gateFor("reelkit", RAW, {}, ["start", FOLDER]), "");
  });

  it("refuses the detached half under Claude Code, where her chat could type it", async () => {
    const w = world({ edits: [{ n: 2, state: { state: "storyboard", approved: { at: "2026-11-23T10:00:00.000Z" } } }] });
    for (const words of [["--now", FOLDER, "finalize", slugOf(2)], ["--now", FOLDER, "start", "reel 2", "lofi", "q1"]]) {
      const r = await reelkit(w, words, { env: { CLAUDECODE: "1" } });
      assert.deepEqual([r.code, r.said], [2, [HELP]], words.join(" "));
    }
    assert.equal(readState(w.dirOf(2)).state, "storyboard");
  });
});

describe("her go", () => {
  it("starts nothing without her go", async () => {
    const w = world({ edits: [{ n: 2, state: { state: "storyboard", step: "storyboard" } }, { n: 1, state: { state: "stopped", job: "edit", step: "cut" } }] });
    await reelkit(w, ["note", FOLDER, slugOf(2), "p02", "Shorter."]);
    assert.equal((await reelkit(w, ["revise", FOLDER, slugOf(2)])).code, 0);
    assert.equal((await reelkit(w, ["resume", FOLDER, slugOf(1)])).code, 0);
    // Those runs end, and the storyboard waits for her again.
    w.live.clear();
    writeState(w.dirOf(2), { slug: slugOf(2), key: "reel 2", mode: "lofi", version: 1, title: "Know your costs", name: nameOf(2), state: "storyboard", step: "storyboard" });
    assert.equal((await reelkit(w, ["start", FOLDER, "main", "--mode", "lofi", "--yes"])).code, 1, "a wide recording's main video is no edit");
    const jobs = () => startedWords(w).map((s) => s[2]);
    assert.deepEqual(jobs(), ["revise", "resume"]);
    // The detached half of finalize, without her go: refused, and the worker never runs.
    const claude = claudeOf(w);
    const r = await reelkit(w, ["--now", FOLDER, "finalize", slugOf(2)], { reelKit: { claude, run } });
    assert.equal(r.code, 1);
    assert.deepEqual([readState(w.dirOf(2)).state, readState(w.dirOf(2)).job], ["storyboard", undefined]);
    // Her go: the note, her approval, and finalize started, marked queued at once by the run it started.
    const go = await reelkit(w, ["go", FOLDER, slugOf(2)]);
    assert.deepEqual([go.code, go.said], [0, ["Approved: Reel 2 (lo-fi, version 1) is being built, which takes a few minutes. Then you'll be asked whether to render it."]]);
    assert.deepEqual(jobs(), ["revise", "resume", "finalize"]);
    const at = new Date(w.t.now()).toISOString();
    assert.deepEqual(JSON.parse(readFileSync(notesFile(w.dirOf(2)), "utf8")).at(-1), { beat: "all", text: "go", at });
    const state = readState(w.dirOf(2));
    assert.deepEqual([state.state, state.job, state.step, state.pid, state.approved], ["queued", "finalize", "cards", 50002, { at }]);
    assert.deepEqual((await reelkit(w, ["go", FOLDER, slugOf(2)])).said, [EDIT_SAY.busy], "a second go waits");
    // Its detached half runs finalize, and the edit is ready. (Here it runs in this process, not as the run her chat started.)
    w.live.clear();
    const ran = await reelkit(w, startedWords(w).at(-1), { reelKit: { claude, run } });
    assert.equal(ran.code, 0, ran.said.join("\n"));
    assert.equal(readState(w.dirOf(2)).state, "ready");
  });

  it("revises from her notes since the last version, and takes her go back", async () => {
    const w = world({ edits: [{ n: 2, state: { state: "storyboard", step: "storyboard" } }] });
    assert.deepEqual((await reelkit(w, ["revise", FOLDER, slugOf(2)])).said, [EDIT_SAY.noNotes]);
    await reelkit(w, ["note", FOLDER, slugOf(2), "p02", "Shorter."]);
    await reelkit(w, ["note", FOLDER, slugOf(2), "all", "Warmer colours."]);
    const r = await reelkit(w, ["revise", FOLDER, slugOf(2)]);
    assert.deepEqual(r.said, [`Reel 2 (lo-fi, version 1) is in the queue for its changes, from 2 notes. Say "how are the Reel Kit edits going?" to follow them.`]);
    const [words] = startedWords(w);
    assert.deepEqual(words, ["--now", FOLDER, "revise", slugOf(2)]);
    writeState(w.dirOf(2), { ...readState(w.dirOf(2)), approved: { at: "earlier" } });
    w.live.clear();
    const ran = await reelkit(w, words, { reelKit: { claude: claudeOf(w), run } });
    assert.equal(ran.code, 0, ran.said.join("\n"));
    const state = readState(w.dirOf(2));
    assert.deepEqual([state.state, state.notesUsed, state.approved], ["storyboard", 2, undefined]);
    w.live.clear();
    assert.deepEqual((await reelkit(w, ["revise", FOLDER, slugOf(2)])).said, [EDIT_SAY.noNotes], "those notes are used");
  });

  it("changes no rendered edit: further Reel Kit changes go into a new edit of the same part, in one line (final review C3)", async () => {
    const w = world({ edits: [{ n: 2, state: { state: "rendered", step: "ready" } }] });
    await reelkit(w, ["note", FOLDER, slugOf(2), "p02", "Shorter."]);
    w.t.started.length = 0;
    const r = await reelkit(w, ["revise", FOLDER, slugOf(2)]);
    assert.deepEqual([r.code, r.said], [1, [EDIT_SAY.renderedNew("reel 2")]]);
    assert.equal(EDIT_SAY.renderedNew("reel 2"), `It is rendered: further Reel Kit changes go into a new edit of the same part. Say "make a Reel Kit edit of Reel 2".`);
    assert.equal(EDIT_SAY.renderedNew("main"), `It is rendered: further Reel Kit changes go into a new edit of the same part. Say "make a Reel Kit edit of the main video".`);
    assert.deepEqual(w.t.started, []);
    // The detached half refuses it too, and runs nothing.
    const half = await reelkit(w, ["--now", FOLDER, "revise", slugOf(2)], { reelKit: { claude: claudeOf(w), run } });
    assert.equal(half.code, 1);
    assert.equal(readState(w.dirOf(2)).state, "rendered");
  });

  it("says so when go, the changes or carrying on couldn't be started, never that it is under way", async () => {
    const w = world({ edits: [{ n: 2, state: { state: "storyboard", step: "storyboard" } }, { n: 1, state: { state: "stopped", job: "edit", step: "cut" } }] });
    await reelkit(w, ["note", FOLDER, slugOf(2), "p02", "Shorter."]);
    w.t.ctx.deps.start = () => undefined;
    for (const [word, n] of [["go", 2], ["revise", 2], ["resume", 1]]) {
      const r = await reelkit(w, [word, FOLDER, slugOf(n)]);
      assert.deepEqual([r.code, r.said], [1, [EDIT_SAY.jobNoRun]], word);
      assert.notEqual(readState(w.dirOf(n)).state, "queued", word);
    }
    assert.equal(EDIT_SAY.jobNoRun, "It couldn't be started on this Mac: say it again, or ask Jason.");
  });

  it("carries on only a stopped edit", async () => {
    const w = world({ edits: [{ n: 2, state: { state: "storyboard" } }] });
    assert.deepEqual((await reelkit(w, ["resume", FOLDER, slugOf(2)])).said, [EDIT_SAY.notStopped]);
    assert.deepEqual(w.t.started, []);
  });
});

describe("HyperFrames leaves a Reel Kit edit alone", () => {
  it("is never the main video's project, nor a Reel's, nor another Mac's", () => {
    const main = entryOf({ key: "main", name: "Pricing- what to charge- main 3fa9c1 Reel Kit v1", mode: "lofi", version: 1, at: "2026-11-23T10:00:00-06:00", machine: "MacBook", from: FROM, workingCopy: COPY });
    assert.equal(byReelKit(main), true);
    assert.equal(isMain(main), false);
    assert.equal(isMain({ ...main, maker: undefined }), true);
    const record = { app: { toolchain: "0.8.208", projects: [main, { ...entry(2), on: "MacBook" }] } };
    assert.equal(madeInApp(record, 2), false);
    assert.equal(projectOnAnotherMac({ home: "/nowhere", machine: "Mac Studio" }, { found: { name: FOLDER }, record }), null);
    assert.equal(projectOnAnotherMac({ home: "/nowhere", machine: "Mac Studio" }, { found: { name: FOLDER }, record }, "reel 2"), null);
  });

  it("keeps a Reel Kit edit of the main video for the earlier kind, as kind --again keeps the main project, and leaves a Reel's", async () => {
    const main = entryOf({ key: "main", name: "Pricing- what to charge- main 3fa9c1 Reel Kit v1", mode: "lofi", version: 1, at: "2026-11-23T10:00:00-06:00", machine: "Mac Studio", from: FROM, workingCopy: COPY });
    const w = world({ record: { answer: { ...ANSWERED, seen: "upright, 0:40" }, version: 4, app: { toolchain: "0.8.208", projects: [main, entry(2)] } } });
    const r = await on(w, "kind", FOLDER, "finished", "--private", "no", "--again");
    assert.equal(r.code, 0, r.said.join("\n"));
    assert.deepEqual(reread(w.found).app.projects.map((p) => [p.key, p.state]), [["main", "kept for an earlier kind"], ["reel 2", "made"]]);
  });

  it("refuses to open a Reel Kit edit as a HyperFrames project, in one line", async () => {
    const w = world({ edits: [{ n: 2, state: { state: "storyboard" } }] });
    const r = await on(w, "app", FOLDER, "reel", "2");
    assert.deepEqual([r.code, r.said], [1, ["Reel 2 of Pricing: what to charge? is a Reel Kit edit: it opens through Reel Kit, not as a HyperFrames project."]]);
    const upright = world({ record: { answer: { ...ANSWERED, seen: "upright, 0:40" }, version: 4, app: { toolchain: "0.8.208", projects: [entryOf({ key: "main", name: "Pricing- what to charge- main 3fa9c1 Reel Kit v1", mode: "lofi", version: 1, at: "2026-11-23T10:00:00-06:00", machine: "Mac Studio", from: FROM, workingCopy: COPY })] } } });
    const m = await on(upright, "app", FOLDER);
    assert.deepEqual([m.code, m.said], [1, ["Pricing: what to charge? is a Reel Kit edit: it opens through Reel Kit, not as a HyperFrames project."]]);
    assert.deepEqual([w.t.started, upright.t.started, reread(w.found).app.projects.length], [[], [], 1]);
  });
});

describe("fix round 1: the queued job looks at the episode again, inside the Mac's lock", () => {
  /** Write the episode's next record: what it is now, with `over` laid over it. */
  const rewrite = (w, over) => {
    const now = reread(w.found);
    writeFileSync(recordFile(w.found.folder, now.rev + 1), recordText({ ...now, rev: now.rev + 1, ...over }));
  };
  /** A HyperFrames project of Reel 2, as `app … reel 2` writes its entry. */
  const HF = { key: "reel 2", name: "Pricing- what to charge- reel 2 v1 3fa9c1", madeAt: "2026-11-23T10:05:00-06:00", on: "Mac Studio", from: FROM, workingCopy: COPY, opened: [], handover: false, fromSuggestion: 2, state: "made" };

  for (const [what, over, line] of [
    ["corrected to a session", { kind: "session", answer: { ...ANSWERED, private: "yes" }, label: "Session, 2026-10-20", session: SESSION_MARK }, NOT_FOR_SESSION],
    ["given a HyperFrames project of the part", { version: 4, app: { toolchain: "0.8.208", projects: [HF] } }, "Reel 2 has a HyperFrames project already, so it is edited there."]
  ]) {
    it(`makes no project when the video was ${what} while its job waited for the Mac`, async () => {
      const w = world();
      assert.equal((await reelkit(w, ["start", FOLDER, "reel", "2", "--mode", "lofi", "--yes"])).code, 0);
      const [words] = startedWords(w);
      // Another job holds the Mac: this one waits, its entry in the queue.
      const held = takeEpisodeLock(macLock(w.t.home), "reelkit edit", () => true);
      assert.ok(held.taken);
      const made = [];
      const scaffold = async (ctx, make) => {
        made.push(make.key);
        return { why: "never here" };
      };
      const half = reelkit(w, words, { reelKit: { scaffold, claude: claudeOf(w), run, every: 20, wait: (ms) => new Promise((done) => setTimeout(done, Math.min(ms, 20))) } });
      await until(() => queuedOf(w.t.home, ID, w.t.ctx.deps.alive).some((j) => j.pid === process.pid), "the half waiting in the queue");
      rewrite(w, over);
      releaseEpisodeLock(macLock(w.t.home), held.text);
      const ended = await half;
      assert.equal(ended.code, 1);
      assert.deepEqual(made, [], "scaffold is never called");
      assert.deepEqual(queuedOf(w.t.home, ID, w.t.ctx.deps.alive), []);
      w.live.clear();
      const status = await reelkit(w, ["status", FOLDER]);
      assert.deepEqual(status.said, [line === NOT_FOR_SESSION ? NOT_FOR_SESSION : `Reel 2: its Reel Kit edit didn't start. ${line}`]);
    });
  }

  it("runs no finalize when the video was corrected to a session while its job waited for the Mac", async () => {
    const w = world({ edits: [{ n: 2, state: { state: "storyboard", step: "storyboard" } }] });
    assert.equal((await reelkit(w, ["go", FOLDER, slugOf(2)])).code, 0);
    const words = startedWords(w).at(-1);
    assert.deepEqual(words, ["--now", FOLDER, "finalize", slugOf(2)]);
    const held = takeEpisodeLock(macLock(w.t.home), "reelkit edit", () => true);
    assert.ok(held.taken);
    w.live.clear();
    const half = reelkit(w, words, { reelKit: { claude: claudeOf(w), run, every: 20, wait: (ms) => new Promise((done) => setTimeout(done, Math.min(ms, 20))) } });
    await until(() => readState(w.dirOf(2)).pid === process.pid, "the half waiting for the Mac");
    rewrite(w, { kind: "session", answer: { ...ANSWERED, private: "yes" }, label: "Session, 2026-10-20", session: SESSION_MARK });
    releaseEpisodeLock(macLock(w.t.home), held.text);
    const ended = await half;
    assert.equal(ended.code, 1, ended.said.join("\n"));
    const state = readState(w.dirOf(2));
    assert.notEqual(state.state, "ready", "the worker never ran");
    assert.equal(state.worker, undefined, "no worker was started");
    assert.equal(state.state, "stopped");
  });

  it("refuses to open a part in HyperFrames while a Reel Kit job for it waits, in one line", async () => {
    const w = world();
    await reelkit(w, ["start", FOLDER, "reel", "2", "--mode", "lofi", "--yes"]);
    const r = await on(w, "app", FOLDER, "reel", "2");
    assert.deepEqual([r.code, r.said], [1, ["Reel 2 of Pricing: what to charge? has a Reel Kit edit waiting to be made: it opens through Reel Kit, not as a HyperFrames project."]]);
    w.live.clear();
    assert.notDeepEqual((await on(w, "app", FOLDER, "reel", "2")).said, r.said, "once that job's run is gone, app goes on");
  });

  it("takes no note that is a go, and gives her the go phrase instead", async () => {
    const w = world({ edits: [{ n: 2, state: { state: "storyboard", step: "storyboard" } }] });
    for (const text of ["go", " GO ", "Go"]) {
      const r = await reelkit(w, ["note", FOLDER, slugOf(2), "all", text]);
      assert.deepEqual([r.code, r.said], [1, [`Only your go approves it: say "go" when it's right.`]], JSON.stringify(text));
    }
    assert.throws(() => readFileSync(notesFile(w.dirOf(2))), /ENOENT/);
    assert.equal((await reelkit(w, ["note", FOLDER, slugOf(2), "p02", "go"])).code, 0, "a beat's note may say go");
    assert.deepEqual(w.t.started, []);
  });

  it("says plainly a part whose run gave no pid, and queues nothing for it", async () => {
    const w = world();
    w.t.ctx.deps.start = (cmd, args) => {
      w.t.started.push([cmd, args]);
      return undefined;
    };
    const r = await reelkit(w, ["start", FOLDER, "reel", "2", "--mode", "lofi", "--yes"]);
    assert.equal(r.code, 1);
    assert.deepEqual(r.said, ["Reel 2 couldn't be started on this Mac: say it again, or ask Jason."]);
    assert.deepEqual(queuedOf(w.t.home, ID, () => true), []);
  });

  it("starts no part it can't put in the queue, and says so", async () => {
    const w = world();
    // The queue's own lock, held by a run that runs: the queue can't be changed.
    mkdirSync(join(queueFile(w.t.home), ".."), { recursive: true });
    writeFileSync(`${queueFile(w.t.home)}.lock`, JSON.stringify({ pid: process.pid, command: "reelkit queue", nonce: "x" }));
    const r = await reelkit(w, ["start", FOLDER, "reel", "2", "--mode", "lofi", "--yes"]);
    assert.equal(r.code, 1);
    assert.deepEqual(r.said, ["Reel 2 couldn't be put in the queue on this Mac, so it wasn't started: say it again, or ask Jason."]);
    assert.deepEqual(w.t.started, []);
  });
});

describe("her render (plan Task 14)", () => {
  /** Edit `n` as the worker leaves it after her go: its composition, ready, with its fingerprint recorded. */
  function finalized(w, n = 2, more = {}) {
    const dir = w.dirOf(n);
    writeFileSync(join(dir, "edit.py"), `TITLE = "Know your costs"\n`);
    mkdirSync(join(dir, "public"), { recursive: true });
    writeFileSync(join(dir, "public", "index.html"), "<html>the composition</html>\n");
    writeState(dir, { ...readState(dir), state: "ready", job: "finalize", step: "ready", approved: { at: "2026-11-23T10:00:00.000Z" }, fingerprint: compositionFingerprint(dir), ...more });
    return dir;
  }
  const SAID = "Reel 2 (lo-fi, version 1)";

  it("has no switch left: status says a built edit is ready to render, her render starts, and no key turns it off", async () => {
    // The final render was switched off (2 December) until its Python ran with no network; it runs so now, and the switch is gone.
    const w = world({ edits: [{ n: 2 }] });
    const dir = finalized(w);
    assert.ok(!Object.hasOwn(EDIT_SAY, "readyOff"));
    assert.ok(!Object.hasOwn(RENDER_SAY, "off"));
    // The old test-only key, given all the same, changes nothing.
    const off = { reelKit: { renderOff: true } };
    assert.deepEqual((await reelkit(w, ["status", FOLDER], off)).said, [`${SAID}: ${EDIT_SAY.ready}`]);
    const r = await reelkit(w, ["render", FOLDER, slugOf(2)], off);
    assert.deepEqual([r.code, r.said], [0, [EDIT_SAY.rendering(SAID), "Rendering takes about 2 minutes for a video this long."]]);
    assert.deepEqual(startedWords(w), [["--now", FOLDER, "render", slugOf(2)]]);
    // Its detached half runs the render, and hands it no such key.
    const seen = [];
    const render = async (ctx, given, deps) => {
      seen.push(deps);
      return { ok: true, file: join(given.dir, "renders", `${slugOf(2)}-v1.mp4`), why: "" };
    };
    const half = await reelkit(w, ["--now", FOLDER, "render", slugOf(2)], { reelKit: { render, renderOff: true } });
    assert.equal(half.code, 0, half.said.join("\n"));
    assert.equal(seen.length, 1);
    assert.ok(!("renderOff" in seen[0]));
    assert.equal(readState(dir).state, "ready");
  });

  it("starts the render of a finalized edit detached, and says so in her words", async () => {
    const w = world({ edits: [{ n: 2 }] });
    const dir = finalized(w);
    const r = await reelkit(w, ["render", FOLDER, slugOf(2)]);
    assert.deepEqual([r.code, r.said], [0, [EDIT_SAY.rendering(SAID), "Rendering takes about 2 minutes for a video this long."]]);
    for (const line of r.said) assert.doesNotMatch(line, PLAIN, line);
    assert.deepEqual(startedWords(w), [["--now", FOLDER, "render", slugOf(2)]]);
    assert.equal(readState(dir).rendering.pid, 50000);
    assert.equal(readState(dir).state, "ready");
    // A second render waits for the first, and status says where it is.
    assert.deepEqual((await reelkit(w, ["render", FOLDER, slugOf(2)])).said, [EDIT_SAY.renderBusy]);
    assert.deepEqual((await reelkit(w, ["status", FOLDER])).said, [`${SAID}: ${EDIT_SAY.renderWaiting}`]);
    assert.equal(startedWords(w).length, 1);
  });

  it("refuses an edit changed in HyperFrames, or not built to render, and starts nothing", async () => {
    const w = world({ edits: [{ n: 2 }] });
    const dir = finalized(w);
    writeFileSync(join(dir, "public", "index.html"), "<html>changed in the app</html>\n");
    const r = await reelkit(w, ["render", FOLDER, slugOf(2)]);
    assert.deepEqual([r.code, r.said], [1, [`${nameOf(2)} was changed in HyperFrames, so Reel Kit won't render it: export it from HyperFrames on This Mac.`]]);
    writeState(dir, { ...readState(dir), state: "storyboard" });
    assert.deepEqual((await reelkit(w, ["render", FOLDER, slugOf(2)])).said, [RENDER_SAY.notBuilt]);
    // Rendered and changed in the app since: the app's, exported there (final review C2). Rendered as it is: rendered already.
    writeState(dir, { ...readState(dir), state: "rendered" });
    assert.deepEqual((await reelkit(w, ["render", FOLDER, slugOf(2)])).said, [`${nameOf(2)} was changed in HyperFrames, so Reel Kit won't render it: export it from HyperFrames on This Mac.`]);
    writeState(dir, { ...readState(dir), fingerprint: compositionFingerprint(dir) });
    assert.deepEqual((await reelkit(w, ["render", FOLDER, slugOf(2)])).said, [RENDER_SAY.rendered]);
    assert.deepEqual((await reelkit(w, ["render", FOLDER, "abc123-reel-9-v1"])).said, [EDIT_SAY.noSuchEdit]);
    assert.deepEqual(w.t.started, []);
    // Rendered with moments Studio's look flagged (Jason, 4 Dec 2026): hers to render again when she sees a flash.
    writeState(dir, { ...readState(dir), renders: [{ ...KEPT, frames: [0.033] }] });
    const again = await reelkit(w, ["render", FOLDER, slugOf(2)]);
    assert.equal(again.code, 0, again.said.join("\n"));
    assert.deepEqual(startedWords(w), [["--now", FOLDER, "render", slugOf(2)]]);
  });

  it("renders in its detached half, under the Mac's lock, and says how it ended", async () => {
    const w = world({ edits: [{ n: 2 }] });
    const dir = finalized(w, 2, { rendering: { pid: 50000, at: "2026-11-23T10:00:00.000Z" } });
    const seen = [];
    const render = async (ctx, given) => {
      seen.push(given);
      return { ok: true, file: join(given.dir, "renders", `${slugOf(2)}-v1.mp4`), why: "" };
    };
    const r = await reelkit(w, ["--now", FOLDER, "render", slugOf(2)], { reelKit: { render } });
    assert.equal(r.code, 0, r.said.join("\n"));
    assert.equal(seen.length, 1);
    assert.equal(seen[0].dir, dir);
    assert.equal(seen[0].entry.name, nameOf(2));
    // Refused under Claude Code, where her chat could type it.
    const again = await reelkit(w, ["--now", FOLDER, "render", slugOf(2)], { reelKit: { render }, env: { CLAUDECODE: "1" } });
    assert.deepEqual([again.code, again.said], [2, [HELP]]);
    assert.equal(seen.length, 1);
    // What status says once it is rendered, and after a render whose checks failed.
    writeState(dir, { ...readState(dir), state: "rendered", rendering: undefined });
    assert.deepEqual((await reelkit(w, ["status", FOLDER])).said, [`${SAID}: ${EDIT_SAY.rendered}`]);
    writeState(dir, { ...readState(dir), state: "ready", lastRender: { at: "2026-11-23T10:00:00.000Z", qa: "failed" } });
    assert.deepEqual((await reelkit(w, ["status", FOLDER])).said, [`${SAID}: ${EDIT_SAY.renderFailed}`]);
  });

  it("fix round 1: refuses a revise while it renders, and knows a render's run by its start too", async () => {
    const w = world({ edits: [{ n: 2 }] });
    const dir = finalized(w);
    await reelkit(w, ["note", FOLDER, slugOf(2), "p02", "Shorter."]);
    assert.equal((await reelkit(w, ["render", FOLDER, slugOf(2)])).code, 0);
    const r = await reelkit(w, ["revise", FOLDER, slugOf(2)]);
    assert.deepEqual([r.code, r.said], [1, [EDIT_SAY.renderBusy]]);
    assert.deepEqual(startedWords(w).map((s) => s[2]), ["render"]);
    // The mark names its run by pid and start: a pid used again by another process is no render.
    writeState(dir, { ...readState(dir), rendering: { pid: 50000, start: "Mon Nov 23 10:00:00 2026", at: "2026-11-23T10:00:00.000Z" } });
    const later = { reelKit: { startOf: () => "Tue Nov 24 09:00:00 2026" } };
    assert.deepEqual((await reelkit(w, ["status", FOLDER], later)).said, [`${SAID}: ${EDIT_SAY.ready}`]);
    const same = { reelKit: { startOf: () => "Mon Nov 23 10:00:00 2026" } };
    assert.deepEqual((await reelkit(w, ["status", FOLDER], same)).said, [`${SAID}: ${EDIT_SAY.renderWaiting}`]);
  });

  it("fix round 1: says why a ready edit won't render, and the lines of a render that left nothing", async () => {
    const w = world({ edits: [{ n: 2 }] });
    const dir = finalized(w);
    writeFileSync(join(dir, "public", "index.html"), "<html>changed in the app</html>\n");
    assert.deepEqual((await reelkit(w, ["status", FOLDER])).said, [`${SAID}: ${nameOf(2)} was changed in HyperFrames, so Reel Kit won't render it: export it from HyperFrames on This Mac.`]);
    writeFileSync(join(dir, "public", "index.html"), "<html>the composition</html>\n");
    writeState(dir, { ...readState(dir), lastRender: { at: "2026-11-23T10:00:00.000Z", qa: "passed", why: "record" } });
    assert.deepEqual((await reelkit(w, ["status", FOLDER])).said, [`${SAID}: ${EDIT_SAY.renderUnrecorded}`]);
    // A render that came out not as Reel Kit makes one has its own line (fix round 2, M5).
    writeState(dir, { ...readState(dir), lastRender: { at: "2026-11-23T10:00:00.000Z", qa: "passed", why: "odd" } });
    assert.deepEqual((await reelkit(w, ["status", FOLDER])).said, [`${SAID}: ${EDIT_SAY.renderOdd}`]);
    assert.notEqual(EDIT_SAY.renderOdd, EDIT_SAY.renderBroke);
    for (const line of [EDIT_SAY.renderFailed, EDIT_SAY.renderBroke, EDIT_SAY.renderUnrecorded, EDIT_SAY.renderOdd]) assert.match(line, /nothing was kept as an export/, line);
    assert.match(EDIT_SAY.renderUnrecorded, /render(ed)? (finished|was made)/i);
    // A rendered edit whose render Studio's look flagged (4 Dec 2026, Jason: kept, and hers to check) says the moments to watch.
    writeState(dir, { ...readState(dir), state: "rendered", renders: [{ ...KEPT, frames: [0.033, 0.133, 82.4] }] });
    writeState(dir, { ...readState(dir), lastRender: { at: KEPT.at, qa: "passed", why: "", frames: [0.033, 0.133, 82.4] } });
    assert.deepEqual((await reelkit(w, ["status", FOLDER])).said, [`${SAID}: ${EDIT_SAY.renderFrames([0.033, 0.133, 82.4])}`]);
    // A render again that then failed (lastRender written anew, later than the kept render) says that it failed and why, never as if it
    // were a new flagged render, and still names the kept render's moments (review of 0b74e0f6).
    const tries = [[{ qa: "failed", why: "qa" }, "qa"], [{ qa: "", why: "stopped" }, "stopped"], [{ qa: "", why: "waited" }, "waited"],
      [{ qa: "passed", why: "odd" }, "odd"], [{ qa: "", why: "planted" }, "planted"], [{ qa: "passed", why: "record" }, "record"], [{ qa: "", why: "error" }, "error"]];
    for (const [last, why] of tries) {
      writeState(dir, { ...readState(dir), lastRender: { at: "2026-11-23T11:00:00.000Z", ...last } });
      assert.deepEqual((await reelkit(w, ["status", FOLDER])).said, [`${SAID}: ${EDIT_SAY.renderAgainFailed(why, [0.033, 0.133, 82.4])}`], why);
    }
    // A failure older than the render kept is not this edit's news.
    writeState(dir, { ...readState(dir), lastRender: { at: "2026-11-23T09:00:00.000Z", qa: "", why: "stopped" } });
    assert.deepEqual((await reelkit(w, ["status", FOLDER])).said, [`${SAID}: ${EDIT_SAY.renderFrames([0.033, 0.133, 82.4])}`]);
    // Her words (need Jason's yes): what failed, that the earlier render is still the one kept, its moments, and what to do.
    assert.equal(EDIT_SAY.renderAgainFailed("qa", [0.033, 82.4]), "it is rendered, but rendering it again didn't pass Reel Kit's own checks, so nothing new was kept: the earlier render is still the one there, and it may have a flash of the wrong picture at 0:00 and 1:22. Ask Jason.");
    assert.equal(EDIT_SAY.renderAgainFailed("stopped", []), "it is rendered, but rendering it again was stopped before it finished (the Mac restarted or logged out, or its run was stopped), so nothing new was kept: the earlier render is still the one there. Say \"render\" again.");
    assert.equal(EDIT_SAY.renderAgainFailed("waited", [0.033]), "it is rendered, but rendering it again waited hours for this Mac while another Reel Kit job held it, so nothing new was kept: the earlier render is still the one there, and it may have a flash of the wrong picture at 0:00. Say \"render\" again.");
    for (const why of ["odd", "planted", "record", "error"]) assert.match(EDIT_SAY.renderAgainFailed(why, []), /^it is rendered, but rendering it again .+, so nothing new was kept: the earlier render is still the one there\. Ask Jason\.$/, why);
    // The skill's "Render it" rule asks to hand off only after a line that says it is rendered and isn't a failed render (review of
    // 35ef392e): each line a render that made nothing leaves says it is built, not rendered, or that nothing new was kept.
    for (const line of [EDIT_SAY.renderFailed, EDIT_SAY.renderBroke, EDIT_SAY.renderStopped, EDIT_SAY.renderWaited, EDIT_SAY.renderUnrecorded, EDIT_SAY.renderOdd, EDIT_SAY.renderPlanted]) {
      assert.match(line, /^it is built, /, line);
    }
    for (const why of ["qa", "stopped", "waited", "odd", "planted", "record", "error"]) assert.match(EDIT_SAY.renderAgainFailed(why, [1]), /, so nothing new was kept: /, why);
    // The plain rendered line once a render is kept again.
    writeState(dir, { ...readState(dir), lastRender: { at: KEPT.at, qa: "passed", why: "", frames: [] } });
    assert.equal(EDIT_SAY.renderFrames([0.033, 82.4]), "it is rendered, but there may be a flash of the wrong picture at 0:00 and 1:22: watch it there, and if you see a flash, ask to render it again.");
    writeState(dir, { ...readState(dir), renders: [{ ...KEPT, frames: [] }] });
    assert.deepEqual((await reelkit(w, ["status", FOLDER])).said, [`${SAID}: ${EDIT_SAY.rendered}`]);
  });

  it("fix round 3: says plainly that a render was refused for something found in its project before it ran", async () => {
    const w = world({ edits: [{ n: 2 }] });
    const dir = finalized(w);
    writeState(dir, { ...readState(dir), lastRender: { at: "2026-11-23T10:00:00.000Z", name: `${slugOf(2)}-v1`, qa: "", why: "planted" } });
    assert.deepEqual((await reelkit(w, ["status", FOLDER])).said, [`${SAID}: ${EDIT_SAY.renderPlanted}`]);
    assert.ok(typeof EDIT_SAY.renderPlanted === "string" && EDIT_SAY.renderPlanted !== EDIT_SAY.renderOdd && EDIT_SAY.renderPlanted !== EDIT_SAY.renderBroke);
    assert.match(EDIT_SAY.renderPlanted, /wasn't rendered/);
    assert.doesNotMatch(EDIT_SAY.renderPlanted, /\/|--|\.py\b|\.json\b/);
  });
});

describe("a run her chat started, its number another process's by now (seam-1)", () => {
  const THEN = "Mon Nov 23 10:00:00 2026";
  /** As `ps` says the starts of the runs her chat starts here (50000 on): first as they started, then once each number is another's. */
  const startedThen = { reelKit: { startOf: (pid) => (pid >= 50000 && pid < 60000 ? THEN : processStart(pid)) } };
  const reusedNow = { reelKit: { startOf: (pid) => (pid >= 50000 && pid < 60000 ? "Wed Dec  2 07:00:00 2026" : processStart(pid)) } };

  it("puts each part in the queue with the start of the run it started, and a part whose run is gone waits no more", async () => {
    const w = world();
    const r = await reelkit(w, ["start", FOLDER, "reel", "2", "--mode", "lo-fi", "--yes"], startedThen);
    assert.equal(r.code, 0, r.said.join("\n"));
    const [job] = JSON.parse(readFileSync(queueFile(w.t.home), "utf8")).jobs;
    assert.deepEqual([job.pid, job.runner], [50000, { pid: 50000, start: THEN }]);
    assert.deepEqual((await reelkit(w, ["status", FOLDER], startedThen)).said, ["Reel 2 (lo-fi): waiting for its turn. Once it starts, it will take about 5 minutes."]);
    // Its number another process's by now: nothing waits, and the part may be asked for again.
    assert.deepEqual((await reelkit(w, ["status", FOLDER], reusedNow)).said, [EDIT_SAY.none]);
    const again = await reelkit(w, ["start", FOLDER, "reel", "2", "--mode", "lo-fi", "--yes"], reusedNow);
    assert.equal(again.code, 0, again.said.join("\n"));
  });

  it("marks an edit with the start of the run it started, and one whose run is gone reads as stopped, to carry on", async () => {
    const w = world({ edits: [{ n: 2, state: { state: "storyboard", step: "storyboard" } }] });
    const r = await reelkit(w, ["go", FOLDER, slugOf(2)], startedThen);
    assert.equal(r.code, 0, r.said.join("\n"));
    const state = readState(w.dirOf(2));
    assert.deepEqual([state.state, state.pid, state.runner], ["queued", 50000, { pid: 50000, start: THEN }]);
    const stopped = stoppedLine({ state: "stopped", step: state.step, why: "died" });
    assert.ok(!(await reelkit(w, ["status", FOLDER], startedThen)).said.some((line) => line.includes(stopped)));
    const now = await reelkit(w, ["status", FOLDER], reusedNow);
    assert.ok(now.said.some((line) => line.includes(stopped)), now.said.join("\n"));
  });

  it("says a start didn't start when it waited longer than any job holds the Mac, and takes it out of the queue", async () => {
    const w = world();
    assert.equal((await reelkit(w, ["start", FOLDER, "reel", "2", "--mode", "lofi", "--yes"])).code, 0);
    const [words] = startedWords(w);
    const held = takeEpisodeLock(macLock(w.t.home), "reelkit edit", () => true);
    assert.ok(held.taken);
    try {
      const scaffold = async () => ({ why: "never here" });
      const half = await reelkit(w, words, { reelKit: { scaffold, claude: claudeOf(w), run, every: 20, waitMost: 60, wait: (ms) => new Promise((done) => setTimeout(done, Math.min(ms, 20))) } });
      assert.equal(half.code, 1, half.said.join("\n"));
    } finally {
      releaseEpisodeLock(macLock(w.t.home), held.text);
    }
    w.live.clear();
    assert.deepEqual(queuedOf(w.t.home, ID, w.t.ctx.deps.alive), []);
    assert.deepEqual((await reelkit(w, ["status", FOLDER])).said, [`Reel 2: its Reel Kit edit didn't start. ${EDIT_SAY.waited}`]);
  });

  it("says a render stopped from outside (a restart, a log-out) can be said again, with no ask Jason (LBS-N1)", async () => {
    const w = world({ edits: [{ n: 2 }] });
    const dir = w.dirOf(2);
    writeFileSync(join(dir, "edit.py"), `TITLE = "Know your costs"\n`);
    mkdirSync(join(dir, "public"), { recursive: true });
    writeFileSync(join(dir, "public", "index.html"), "<html>the composition</html>\n");
    writeState(dir, { ...readState(dir), state: "ready", job: "finalize", step: "ready", approved: { at: "2026-11-23T10:00:00.000Z" }, fingerprint: compositionFingerprint(dir), lastRender: { at: "2026-12-02T10:00:00.000Z", qa: "", why: "stopped" } });
    assert.deepEqual((await reelkit(w, ["status", FOLDER])).said, [`Reel 2 (lo-fi, version 1): ${EDIT_SAY.renderStopped}`]);
    assert.doesNotMatch(EDIT_SAY.renderStopped, /ask Jason/);
    assert.match(EDIT_SAY.renderStopped, /say "render" again/);
  });

  it("says a render that waited longer than any job holds the Mac rendered nothing, and hands the render its limit", async () => {
    const w = world({ edits: [{ n: 2 }] });
    const dir = w.dirOf(2);
    writeFileSync(join(dir, "edit.py"), `TITLE = "Know your costs"\n`);
    mkdirSync(join(dir, "public"), { recursive: true });
    writeFileSync(join(dir, "public", "index.html"), "<html>the composition</html>\n");
    writeState(dir, { ...readState(dir), state: "ready", job: "finalize", step: "ready", approved: { at: "2026-11-23T10:00:00.000Z" }, fingerprint: compositionFingerprint(dir), lastRender: { at: "2026-12-02T10:00:00.000Z", qa: "", why: "waited" } });
    assert.deepEqual((await reelkit(w, ["status", FOLDER])).said, [`Reel 2 (lo-fi, version 1): ${EDIT_SAY.renderWaited}`]);
    const seen = [];
    const render = async (ctx, given, deps) => (seen.push(deps), { ok: false, file: null, why: RENDER_SAY.waited });
    const half = await reelkit(w, ["--now", FOLDER, "render", slugOf(2)], { reelKit: { render, waitMost: 60 } });
    assert.equal(half.code, 1);
    assert.equal(seen[0].waitMost, 60);
  });
});

describe("the worker's sign-in (RK7-11)", () => {
  /** A program for runJob to start as `claude` that keeps, in its log, what it was started with: { program, runs }. */
  function loggedClaude(w) {
    const log = join(w.t.dir, `claude-${Math.random().toString(36).slice(2)}.log`);
    const program = join(w.t.dir, `claude-${Math.random().toString(36).slice(2)}`);
    writeFileSync(program, `#!/bin/sh\nCLAUDE_WORKER_STANDIN='' CLAUDE_WORKER_LOG='${log}' exec '${process.execPath}' '${STAND_IN}' "$@"\n`);
    chmodSync(program, 0o755);
    return { program, runs: () => (existsSync(log) ? readFileSync(log, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []) };
  }

  it("starts the worker with the Mac user's name from the run's own environment, or the Mac's word for it, and nothing else of it", async () => {
    // RK7's first real edit (3 Dec): the worker stopped at intake, "Not logged in · Please run /login". The detached half gave claude no
    // USER: runJob took its base from ctx.base, which nothing but a test set, and claude 2.1.335 looks its sign-in up in the Keychain
    // by the account `process.env.USER || os.userInfo().username`, which found none without USER. RK21's harness gave the worker USER
    // itself, so the real-worker check passed.
    const me = userInfo().username;
    const cases = [
      [{ USER: "sallie", LOGNAME: "sallie", HOME: "/elsewhere", LANG: "C", OTHER: "x", CLAUDE_CODE_SESSION_ID: "s1" }, "sallie", "sallie"],
      [{}, me, me],
      [{ USER: "", LOGNAME: "" }, me, me],
      [{ USER: "sallie" }, "sallie", me]
    ];
    for (const [env, user, logname] of cases) {
      const w = world();
      assert.equal((await reelkit(w, ["start", FOLDER, "reel", "1", "--mode", "lofi", "--yes"])).code, 0);
      const [words] = startedWords(w);
      const scaffold = async (ctx, make) => {
        mkdirSync(join(w.dirOf(1), "work"), { recursive: true });
        writeState(w.dirOf(1), { slug: slugOf(1), key: make.key, mode: make.mode, version: 1, title: make.title, name: nameOf(1) });
        return { dir: w.dirOf(1), slug: slugOf(1), name: nameOf(1), version: 1, from: FROM, workingCopy: COPY };
      };
      w.live.clear();
      const claude = loggedClaude(w);
      const ran = await reelkit(w, words, { env, reelKit: { scaffold, claude: claude.program, run, every: 20, wait: (ms) => new Promise((done) => setTimeout(done, Math.min(ms, 20))) } });
      assert.equal(ran.code, 0, ran.said.join("\n"));
      const [one] = claude.runs();
      assert.deepEqual([one.env.USER, one.env.LOGNAME], [user, logname], JSON.stringify(env));
      // Only the name: HOME is Studio's home and LANG Reel Kit's own, and nothing else of the run's environment reaches the worker.
      assert.equal(one.env.HOME, w.t.home);
      assert.equal(one.env.LANG, "en_US.UTF-8", JSON.stringify(env));
      assert.ok(!("OTHER" in one.env) && !("CLAUDE_CODE_SESSION_ID" in one.env), JSON.stringify(Object.keys(one.env)));
    }
  });
});

describe("an edit started from her chat in the app (the first real run, 25 Dec 2026)", () => {
  // She chose Make a Reel Kit edit, Lo-fi, Send: `reelkit start` queued the job, and twenty seconds later it had failed at intake with
  // why "tmp". Her chat's claude is given a short folder of its own as Claude Code's temp base (chat-lock.js chatEnv), every command the
  // chat runs inherits it, the detached half too (detached.js spawnDetached takes only CLAUDECODE out), and this Mac's facts took it
  // for the Mac's base: the worker's own folder was to be made inside the chat's, longer than Claude Code keeps. Here both halves run
  // with the chat's environment (app-chat-env.js), nothing stands in for this Mac's facts, and the worker's folder is made by the real
  // freshClaudeTmp, held to Claude Code's limit as it would be in the Mac's own /private/tmp.
  const uid = process.getuid();
  /** A program for runJob to start as `claude` that keeps, in its log, what it was started with: { program, runs }. */
  function loggedClaude(w) {
    const log = join(w.t.dir, `claude-${Math.random().toString(36).slice(2)}.log`);
    const program = join(w.t.dir, `claude-${Math.random().toString(36).slice(2)}`);
    writeFileSync(program, `#!/bin/sh\nCLAUDE_WORKER_STANDIN='' CLAUDE_WORKER_LOG='${log}' exec '${process.execPath}' '${STAND_IN}' "$@"\n`);
    chmodSync(program, 0o755);
    return { program, runs: () => (existsSync(log) ? readFileSync(log, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []) };
  }
  /** Start an edit of Reel 1 from her chat's environment `asked`, run its detached half with `detached`, and give what the worker's
      claude was started with and how the half ended. */
  async function started(w, chat, asked, detached) {
    const first = await withEnv(asked, () => reelkit(w, ["start", FOLDER, "reel", "1", "--mode", "lofi", "--yes"], { env: asked }));
    assert.equal(first.code, 0, first.said.join("\n"));
    assert.deepEqual(queuedOf(w.t.home, ID, w.t.ctx.deps.alive).map((j) => [j.key, j.mode, j.job]), [["reel 1", "lofi", "edit"]]);
    const [words] = startedWords(w);
    const scaffold = async (ctx, make) => {
      mkdirSync(join(w.dirOf(1), "work"), { recursive: true });
      writeState(w.dirOf(1), { slug: slugOf(1), key: make.key, mode: make.mode, version: 1, title: make.title, name: nameOf(1) });
      return { dir: w.dirOf(1), slug: slugOf(1), name: nameOf(1), version: 1, from: FROM, workingCopy: COPY };
    };
    w.live.clear();
    const claude = loggedClaude(w);
    const facts = [];
    const reelKit = {
      scaffold, claude: claude.program, run, every: 20, wait: (ms) => new Promise((done) => setTimeout(done, Math.min(ms, 20))),
      claudeTmp: (given) => {
        facts.push(given);
        return freshClaudeTmp(given, chat.most);
      }
    };
    // The half is no command of Claude Code's (CLAUDECODE is taken out), whatever these tests themselves are run from.
    const ran = await withEnv({ CLAUDECODE: undefined, ...detached }, () => reelkit(w, words, { env: detached, reelKit }));
    return { ran, runs: claude.runs(), facts, state: readState(w.dirOf(1)) };
  }

  it("starts its worker as one started from the Claude app's chat does: the worker's folder in the Mac's shared folder, short enough for Claude Code", async () => {
    const w = world();
    const base = realpathSync(mkdtempSync(join(w.t.dir, "tmp-")));
    const chat = appChat({ tmp: base, uid, home: w.t.home });
    // What her chat's claude gives a command, and what the detached half is started with: the same but CLAUDECODE.
    const asked = { ...chat.env, CLAUDECODE: "1" };
    const { ran, runs, facts, state } = await started(w, chat, asked, chat.env);
    assert.equal(ran.code, 0, `${ran.said.join("\n")} (the edit's state: ${JSON.stringify([state?.state, state?.step, state?.why])})`);
    assert.equal(state.state, "storyboard");
    assert.equal(runs.length, 1);
    assert.equal(facts[0].tmp, chat.base, "this Mac's base, never the chat's own folder");
    const own = runs[0].env.CLAUDE_CODE_TMPDIR;
    assert.equal(dirname(own), chat.shared);
    assert.match(basename(own), /^r[A-Za-z0-9]{6}$/);
    assert.ok(!own.startsWith(`${chat.folder}/`));
    assert.deepEqual(readdirSync(chat.folder), [], "nothing was made in the chat's own folder");
    assert.ok(chat.inMac(join(own, `claude-${uid}`)) <= CLAUDE_TMP_MOST, own);
    // Nothing of her chat reaches the worker: not its mark, not its id.
    assert.ok(!("BRIMM_STUDIO_CHAT" in runs[0].env) && !("CLAUDE_CODE_SESSION_ID" in runs[0].env), JSON.stringify(Object.keys(runs[0].env)));
  });

  it("starts it as before from a chat that is not the app's, where the temp base named is the Mac's own and no run's folder: read as it is", async () => {
    const w = world();
    const base = realpathSync(mkdtempSync(join(w.t.dir, "tmp-")));
    // The Claude app's chat names no temp base, and this Mac's is then /tmp, which no test writes in (every other test here runs so, with
    // a stand-in for the worker's folder; claude-tmp.test.js holds the reading itself). This base stands in for it, named as a Mac that
    // sets one of its own names it. The chat made in it is only for the limit and the measure.
    const chat = appChat({ tmp: base, uid, home: w.t.home });
    const session = { CLAUDE_CODE_SESSION_ID: chat.env.CLAUDE_CODE_SESSION_ID, CLAUDE_CODE_TMPDIR: base };
    const { ran, runs, facts } = await started(w, chat, { ...session, CLAUDECODE: "1" }, session);
    assert.equal(ran.code, 0, ran.said.join("\n"));
    assert.equal(facts[0].tmp, chat.base);
    assert.equal(dirname(runs[0].env.CLAUDE_CODE_TMPDIR), chat.shared);
    assert.match(basename(runs[0].env.CLAUDE_CODE_TMPDIR), /^r[A-Za-z0-9]{6}$/);
  });
});

describe("a Reel Kit job that ends badly says so in a banner (the silent failure after RK7)", () => {
  /** A `claude` that ends at once, as the real one did for RK7 ("Not logged in"), with no step done. */
  function notSignedIn(w) {
    const program = join(w.t.dir, `claude-out-${Math.random().toString(36).slice(2)}`);
    writeFileSync(program, "#!/bin/sh\necho 'Not logged in · Please run /login' >&2\nexit 1\n");
    chmodSync(program, 0o755);
    return program;
  }
  /** A scaffold that makes Reel `make.key`'s project as Reel Kit's new.py would. */
  const scaffoldOf = (w, n) => async (ctx, make) => {
    mkdirSync(join(w.dirOf(n), "work"), { recursive: true });
    writeState(w.dirOf(n), { slug: slugOf(n), key: make.key, mode: make.mode, version: 1, title: make.title, name: nameOf(n) });
    return { dir: w.dirOf(n), slug: slugOf(n), name: nameOf(n), version: 1, from: FROM, workingCopy: COPY };
  };
  const quick = { every: 20, wait: (ms) => new Promise((done) => setTimeout(done, Math.min(ms, 20))) };
  /** The video's own name, as she gave it. */
  const titleOf = (w) => reread(w.found).name.text;

  it("says it in her words, with no path, code or command", () => {
    assert.equal(EDIT_SAY.endedEdit("reel 2", "Pricing"), `Reel Kit couldn't finish its edit of Reel 2 of "Pricing". Say "how are the Reel Kit edits going?" to see why.`);
    assert.equal(EDIT_SAY.endedEdit("main", "Pricing"), `Reel Kit couldn't finish its edit of the main video of "Pricing". Say "how are the Reel Kit edits going?" to see why.`);
    assert.equal(EDIT_SAY.endedRender("reel 2", "Pricing"), `Reel Kit couldn't render Reel 2 of "Pricing". Say "how are the Reel Kit edits going?" to see why.`);
    assert.equal(EDIT_SAY.endedSomewhere, "A Reel Kit edit on this Mac couldn't be finished: ask Jason.");
    for (const line of [EDIT_SAY.endedEdit("reel 2", "x"), EDIT_SAY.endedRender("main", "x"), EDIT_SAY.endedSomewhere]) assert.doesNotMatch(line, PLAIN, line);
  });

  it("posts one banner when a start fails at its first step, as RK7 did", async () => {
    const w = world();
    assert.equal((await reelkit(w, ["start", FOLDER, "reel", "2", "--mode", "hifi", "--yes"])).code, 0);
    assert.deepEqual(w.t.notices, [], "her chat's half posts nothing");
    const [words] = startedWords(w);
    w.live.clear();
    const ran = await reelkit(w, words, { reelKit: { scaffold: scaffoldOf(w, 2), claude: notSignedIn(w), run, ...quick } });
    assert.equal(ran.code, 1, ran.said.join("\n"));
    assert.equal(readState(w.dirOf(2)).state, "failed");
    assert.deepEqual(w.t.notices, [EDIT_SAY.endedEdit("reel 2", titleOf(w))]);
  });

  it("posts one when a start made no project", async () => {
    const w = world();
    assert.equal((await reelkit(w, ["start", FOLDER, "main", "--mode", "hifi", "--yes"], {})).code, 1, "a wide main video is no edit");
    assert.equal((await reelkit(w, ["start", FOLDER, "reel", "1", "--mode", "hifi", "--yes"])).code, 0);
    const [words] = startedWords(w);
    w.live.clear();
    const ran = await reelkit(w, words, { reelKit: { scaffold: async () => ({ why: "Reel Kit could not start this edit: ask Jason." }), claude: claudeOf(w), run } });
    assert.equal(ran.code, 1);
    assert.deepEqual(w.t.notices, [EDIT_SAY.endedEdit("reel 1", titleOf(w))]);
  });

  it("posts one that it is ready when a start ends at its storyboard (Jason, 4 Dec 2026)", async () => {
    const w = world();
    assert.equal((await reelkit(w, ["start", FOLDER, "reel", "1", "--mode", "lofi", "--yes"])).code, 0);
    const [words] = startedWords(w);
    w.live.clear();
    const ran = await reelkit(w, words, { reelKit: { scaffold: scaffoldOf(w, 1), claude: claudeOf(w), run, ...quick } });
    assert.equal(ran.code, 0, ran.said.join("\n"));
    assert.deepEqual(w.t.notices, [EDIT_SAY.readyEdit("reel 1", "lofi", titleOf(w))]);
  });

  it("says it is ready in her words, with no path, code or command", () => {
    assert.equal(EDIT_SAY.readyEdit("main", "hifi", "RK7 upright test"), `Your hi-fi edit of the main video of "RK7 upright test" is ready: say "show me the storyboard" in your BRIMM Video chat to see it.`);
    assert.doesNotMatch(EDIT_SAY.readyEdit("reel 2", "showcase", "x"), PLAIN);
    assert.doesNotMatch(EDIT_SAY.readySomewhere, PLAIN);
  });

  it("posts one when changes stop on a usage limit, and that it is ready when they reach the storyboard", async () => {
    const w = world({ edits: [{ n: 2, state: { state: "storyboard", step: "storyboard" } }] });
    await reelkit(w, ["note", FOLDER, slugOf(2), "p02", "Shorter."]);
    assert.equal((await reelkit(w, ["revise", FOLDER, slugOf(2)])).code, 0);
    const words = startedWords(w).at(-1);
    w.live.clear();
    const ran = await reelkit(w, words, { reelKit: { claude: claudeOf(w, "usage-limit"), run, ...quick } });
    assert.equal(ran.code, 1, ran.said.join("\n"));
    assert.equal(readState(w.dirOf(2)).state, "stopped");
    assert.deepEqual(w.t.notices, [EDIT_SAY.endedEdit("reel 2", titleOf(w))]);
    // Carried on, it reaches its storyboard: nothing more is posted.
    w.t.notices.length = 0;
    assert.equal((await reelkit(w, ["resume", FOLDER, slugOf(2)])).code, 0);
    w.live.clear();
    const again = await reelkit(w, startedWords(w).at(-1), { reelKit: { claude: claudeOf(w), run, ...quick } });
    assert.equal(again.code, 0, again.said.join("\n"));
    assert.deepEqual(w.t.notices, [EDIT_SAY.readyEdit("reel 2", "lofi", titleOf(w))], "carried on to its storyboard, it is ready");
  });

  it("posts nothing when another run has the job already", async () => {
    const w = world({ edits: [{ n: 2, state: { state: "working", job: "revise", step: "cut", pid: 50999 } }] });
    w.live.add(50999);
    const ran = await reelkit(w, ["--now", FOLDER, "resume", slugOf(2)], { reelKit: { claude: claudeOf(w), run, ...quick } });
    assert.equal(ran.code, 1, ran.said.join("\n"));
    assert.equal(readState(w.dirOf(2)).state, "working");
    assert.deepEqual(w.t.notices, []);
  });

  it("names no video when the gate refuses it by the end", async () => {
    const w = world();
    assert.equal((await reelkit(w, ["start", FOLDER, "reel", "1", "--mode", "hifi", "--yes"])).code, 0);
    const [words] = startedWords(w);
    w.live.clear();
    // Corrected to a session while its project was being made.
    const scaffold = async () => {
      const now = reread(w.found);
      writeFileSync(recordFile(w.found.folder, now.rev + 1), recordText({ ...now, rev: now.rev + 1, kind: "session", answer: { ...ANSWERED, private: "yes" }, label: "Session, 2026-10-20", session: SESSION_MARK }));
      return { why: "Reel Kit could not start this edit: ask Jason." };
    };
    const ran = await reelkit(w, words, { reelKit: { scaffold, claude: claudeOf(w), run } });
    assert.equal(ran.code, 1);
    assert.deepEqual(w.t.notices, [EDIT_SAY.endedSomewhere]);
  });

  it("posts one when a render keeps nothing, one that it is rendered (Jason, 4 Dec 2026), and none when another render of it runs", async () => {
    const w = world({ edits: [{ n: 2 }] });
    const dir = w.dirOf(2);
    writeState(dir, { ...readState(dir), state: "ready", job: "finalize", step: "ready", approved: { at: "2026-11-23T10:00:00.000Z" } });
    const endingAs = (ended) => async () => ended;
    const words = ["--now", FOLDER, "render", slugOf(2)];
    assert.equal((await reelkit(w, words, { reelKit: { render: endingAs({ ok: true, file: join(dir, "renders", "x.mp4"), why: "" }) } })).code, 0);
    assert.deepEqual(w.t.notices, [EDIT_SAY.renderedEdit("reel 2", "lofi", titleOf(w))]);
    w.t.notices.length = 0;
    assert.equal((await reelkit(w, words, { reelKit: { render: endingAs({ ok: false, file: null, why: RENDER_SAY.busy }) } })).code, 1);
    assert.deepEqual(w.t.notices, []);
    assert.equal((await reelkit(w, words, { reelKit: { render: endingAs({ ok: false, file: null, why: RENDER_SAY.failed }) } })).code, 1);
    assert.deepEqual(w.t.notices, [EDIT_SAY.endedRender("reel 2", titleOf(w))]);
  });

  it("tells her the moments to watch when the render it kept was flagged, in its end line and its banner", async () => {
    const w = world({ edits: [{ n: 2 }] });
    const dir = w.dirOf(2);
    writeState(dir, { ...readState(dir), state: "ready", job: "finalize", step: "ready", approved: { at: "2026-11-23T10:00:00.000Z" } });
    const render = async () => ({ ok: true, file: join(dir, "renders", "x.mp4"), why: "", frames: [0.033, 82.4] });
    const ran = await reelkit(w, ["--now", FOLDER, "render", slugOf(2)], { reelKit: { render } });
    assert.equal(ran.code, 0);
    assert.ok(ran.said.some((line) => line.endsWith(RENDER_SAY.frames([0.033, 82.4]))), ran.said.join("\n"));
    assert.deepEqual(w.t.notices, [EDIT_SAY.renderedFramesEdit("reel 2", "lofi", titleOf(w), [0.033, 82.4])]);
    assert.equal(EDIT_SAY.renderedFramesEdit("reel 2", "lofi", "Pricing", [0.033, 82.4]), 'Your lo-fi edit of Reel 2 of "Pricing" is rendered, but there may be a flash of the wrong picture at 0:00 and 1:22: watch it there before you hand it off.');
  });
});

describe("the time an edit takes (RK7, 4 Dec 2026)", () => {
  const ONE_AT_A_TIME = "This Mac makes one Reel Kit edit at a time, and you can carry on while it works.";
  const ROUGH = "Lo-fi and showcase are rough guesses until an edit of each has been timed.";

  it("without a yes, says each mode's time for the part and queues nothing", async () => {
    const w = world();
    const r = await reelkit(w, ["start", FOLDER, "reel", "2", "--mode", "hifi"]);
    assert.equal(r.code, 0, r.said.join("\n"));
    assert.deepEqual(r.said, [
      `Reel 2 is about 10 seconds long. A hi-fi edit will take about 10 minutes; lo-fi about 5 and showcase about 15. ${ROUGH}`,
      ONE_AT_A_TIME
    ]);
    for (const line of r.said) assert.doesNotMatch(line, PLAIN, line);
    assert.deepEqual(w.t.started, []);
    assert.deepEqual(queuedOf(w.t.home, ID, w.t.ctx.deps.alive), []);
    assert.deepEqual((await reelkit(w, ["status", FOLDER])).said, [EDIT_SAY.none]);
  });

  it("puts the mode she chose first, and says each Reel's time when several are asked for", async () => {
    const w = world();
    const r = await reelkit(w, ["start", FOLDER, "reel", "1", "reel", "2", "--mode", "lofi"]);
    assert.deepEqual(r.said, [
      `Reel 1 is about 5 seconds long. A lo-fi edit will take about 5 minutes; hi-fi about 10 and showcase about 15. ${ROUGH}`,
      `Reel 2 is about 10 seconds long. A lo-fi edit will take about 5 minutes; hi-fi about 10 and showcase about 15. ${ROUGH}`,
      ONE_AT_A_TIME
    ]);
    assert.deepEqual(w.t.started, []);
  });

  it("says the Mac is busy when another Reel Kit job waits or runs", async () => {
    const w = world();
    assert.equal((await reelkit(w, ["start", FOLDER, "reel", "1", "--mode", "lofi", "--yes"])).code, 0);
    const r = await reelkit(w, ["start", FOLDER, "reel", "2", "--mode", "showcase"]);
    assert.deepEqual(r.said, [
      `Reel 2 is about 10 seconds long. A showcase edit will take about 15 minutes; hi-fi about 10 and lo-fi about 5. ${ROUGH}`,
      EDIT_SAY.macBusy,
      ONE_AT_A_TIME
    ]);
    assert.equal(w.t.started.length, 1);
  });

  /** A world whose Reel 2 runs `from` to `to`. */
  function withReel2({ from, to }) {
    const w = world();
    const now = reread(w.found);
    const reels = now.reels.map((r) => (r.n === 2 ? { ...r, from, to } : r));
    writeFileSync(recordFile(w.found.folder, now.rev + 1), recordText({ ...now, rev: now.rev + 1, reels }));
    return w;
  }

  it("says a long edit in hours (review of #91, finding 3)", async () => {
    const w = withReel2({ from: 0, to: 360 });
    const r = await reelkit(w, ["start", FOLDER, "reel", "2", "--mode", "hifi"]);
    assert.equal(r.said[0], `Reel 2 is about 6 minutes long. A hi-fi edit will take about 1 hour; lo-fi about 1 hour and showcase about 2 hours. ${ROUGH}`);
  });

  it("says the Mac is busy when a Reel Kit job holds it with nothing in the queue (a guard, review of #91, finding 6: true before it too)", async () => {
    const w = world();
    w.live.add(4321);
    mkdirSync(join(macLock(w.t.home), ".."), { recursive: true });
    writeFileSync(macLock(w.t.home), JSON.stringify({ pid: 4321, command: "reelkit render", nonce: "n" }));
    const r = await reelkit(w, ["start", FOLDER, "reel", "1", "--mode", "lofi"]);
    assert.deepEqual(r.said.slice(1), [EDIT_SAY.macBusy, ONE_AT_A_TIME]);
  });

  it("refuses without a yes as with one", async () => {
    const w = world();
    const r = await reelkit(w, ["start", FOLDER, "main", "--mode", "lofi"]);
    assert.equal(r.code, 1, "a wide recording's main video is no edit");
    assert.ok(!r.said.includes(ONE_AT_A_TIME));
  });

  it("queues only with a yes, and says today's lines", async () => {
    const w = world();
    const r = await reelkit(w, ["start", FOLDER, "reel", "2", "--mode", "hifi", "--yes"]);
    assert.equal(r.code, 0);
    assert.equal(r.said[0], "Reel 2 is in the queue for a hi-fi Reel Kit edit.");
    assert.equal(w.t.started.length, 1);
  });

  /** A world with Reel 2's first edit at work at `step`, its worker started `minutes` ago. */
  function atWork({ mode = "hifi", step = "build", minutes = null, job = "edit", minutesLeft, cutout = true, extra = {} } = {}) {
    const started = Date.parse("2026-12-04T09:43:30");
    const workerStart = "Fri Dec  4 09:43:30 2026";
    const w = world({ edits: [{ n: 2, mode, state: { state: "working", job, step, pid: process.pid, ...(minutes === null ? {} : { workerStart }), ...(minutesLeft ? { minutesLeft } : {}), ...extra } }] });
    if (minutes !== null) w.t.ctx.deps.now = () => started + minutes * 60000;
    if (cutout) {
      mkdirSync(join(w.dirOf(2), "assets"), { recursive: true });
      writeFileSync(join(w.dirOf(2), "assets", "subject.webm"), "");
    }
    return w;
  }
  const lines = async (w) => (await reelkit(w, ["status", FOLDER])).said;

  it("says the first edit's time and what is left, in place of Reel Kit's own guess", async () => {
    const said = await lines(atWork({ minutes: 5, minutesLeft: 20 }));
    assert.deepEqual(said, ["Reel 2 (hi-fi, version 1): being made, at build.", "Reel 2 is about 10 seconds long, so the first edit will take about 10 minutes: about 5 minutes left."]);
  });

  it("says it's taking longer than usual once a step runs past its share", async () => {
    const said = await lines(atWork({ minutes: 9 }));
    assert.deepEqual(said, ["Reel 2 (hi-fi, version 1): being made, at build.", "Reel 2 is about 10 seconds long, so the first edit usually takes about 10 minutes. It's taking longer than usual: there's no need to do anything."]);
  });

  it("marks a mode not yet timed as a rough guess", async () => {
    const said = await lines(atWork({ mode: "showcase", minutes: 6 }));
    assert.deepEqual(said, ["Reel 2 (showcase, version 1): being made, at build.", "Reel 2 is about 10 seconds long, so the first edit will take about 15 minutes (a rough guess until a showcase edit has been timed): about 9 minutes left."]);
  });

  it("leaves the cutout out once the cut step is over without it", async () => {
    // Hi-fi, 8 seconds without the cutout: about 8.5 minutes, so 7 minutes in at build is past its share.
    const said = await lines(atWork({ minutes: 7.5, cutout: false }));
    assert.match(said[1], /It's taking longer than usual/);
    const ran = await lines(atWork({ minutes: 7.5 }));
    assert.match(ran[1], /about 2 minutes left/, "with the cutout run, 7.5 minutes in is on time");
  });

  it("counts the time left from the step a carry on began at (review of #91, finding 4)", async () => {
    // Hi-fi, 10 seconds: about 10.3 minutes in all, 5 of them before build. Counted from the start, 1 minute in would leave about 10.
    const said = await lines(atWork({ minutes: 1, extra: { resumedAt: "build" } }));
    assert.equal(said[1], "Reel 2 is about 10 seconds long, so the first edit will take about 10 minutes: about 5 minutes left.");
  });

  it("says only the time, never late, before its worker's start is known, however long ago it was made (review of #91, finding 4)", async () => {
    const w = atWork({ extra: { madeAt: "2026-12-04T06:00:00-05:00" } });
    w.t.ctx.deps.now = () => Date.parse("2026-12-04T12:00:00-05:00");
    assert.deepEqual(await lines(w), ["Reel 2 (hi-fi, version 1): being made, at build.", "Reel 2 is about 10 seconds long, so the first edit will take about 10 minutes."]);
  });

  it("keeps Reel Kit's own guess for changes after her notes", async () => {
    const said = await lines(atWork({ job: "revise", step: "build", minutesLeft: 7 }));
    assert.deepEqual(said, ["Reel 2 (hi-fi, version 1): being made, at build: about 7 minutes left, by Reel Kit's own guess."]);
  });
});

describe("telling her when the storyboard is ready (Jason, 4 Dec 2026)", () => {
  /** A world with Reel 2 at work, and a wait that calls `change` on each look, the clock moved on by each. */
  function waiting({ state = { state: "working", job: "edit", step: "build", pid: process.pid }, mode = "hifi" } = {}) {
    const w = world({ edits: [{ n: 2, mode, state }] });
    let clock = Date.parse("2026-12-04T10:00:00");
    w.t.ctx.deps.now = () => clock;
    w.looks = 0;
    w.change = () => {};
    w.t.ctx.deps.wait = async (ms) => {
      clock += ms;
      w.looks++;
      w.change(w.looks);
    };
    return w;
  }
  const setState = (w, more) => writeState(w.dirOf(2), { ...readState(w.dirOf(2)), ...more });

  it("waits until the edit's storyboard is made, then says its line and gives her chat its id", async () => {
    const w = waiting();
    w.change = (n) => n === 3 && setState(w, { state: "storyboard", step: "storyboard" });
    const r = await reelkit(w, ["wait", FOLDER]);
    assert.equal(r.code, 0);
    assert.equal(w.looks, 3);
    assert.deepEqual(r.said, [`Reel 2 (hi-fi, version 1): ${EDIT_SAY.storyboard}`]);
    assert.deepEqual(r.forClaude, [`${FOR_CLAUDE}${slugOf(2)}`]);
  });

  it("says a stopped edit's line, which tells her how to carry on", async () => {
    const w = waiting();
    w.change = () => setState(w, { state: "stopped", step: "build", why: "usage" });
    const r = await reelkit(w, ["wait", FOLDER]);
    assert.deepEqual(r.said, [`Reel 2 (hi-fi, version 1): ${stoppedLine({ state: "stopped", step: "build", why: "usage" })}`]);
  });

  it("says an edit that couldn't be made", async () => {
    const w = waiting();
    w.change = () => setState(w, { state: "failed", why: "error" });
    assert.deepEqual((await reelkit(w, ["wait", FOLDER])).said, [`Reel 2 (hi-fi, version 1): ${EDIT_SAY.failed}`]);
  });

  it("gives up after 3 hours, and says how to follow it", async () => {
    const w = waiting();
    const r = await reelkit(w, ["wait", FOLDER]);
    assert.deepEqual(r.said, [EDIT_SAY.stillMade]);
    assert.equal(EDIT_SAY.stillMade, `It's still being made after 3 hours. Say "how are the Reel Kit edits going?" to see where it is.`);
    assert.ok(w.looks >= 3 * 60 * 4 - 1 && w.looks <= 3 * 60 * 4 + 1, `${w.looks} looks`);
  });

  it("waits for an edit still in the queue, and says when it didn't start", async () => {
    const w = waiting({ state: { state: "storyboard", step: "storyboard" } });
    assert.equal((await reelkit(w, ["start", FOLDER, "reel", "1", "--mode", "lofi", "--yes"])).code, 0);
    w.change = (n) => {
      if (n !== 2) return;
      // Its run ends without a project, and leaves why for status (startResult).
      w.live.clear();
      mkdirSync(episodeWork(w.t.home, FOLDER), { recursive: true });
      writeFileSync(join(episodeWork(w.t.home, FOLDER), "reel-kit-reel-1.start.json"), `${JSON.stringify({ key: "reel 1", why: "Reel Kit could not start this edit: ask Jason.", at: "2026-12-04T10:00:30Z" })}\n`);
    };
    const r = await reelkit(w, ["wait", FOLDER]);
    assert.equal(w.looks, 2);
    assert.deepEqual(r.said, ["Reel 1: its Reel Kit edit didn't start. Reel Kit could not start this edit: ask Jason."], "only the edit it waited for");
  });

  it("says so at once when nothing of the video is being made", async () => {
    const w = waiting({ state: { state: "storyboard", step: "storyboard" } });
    const r = await reelkit(w, ["wait", FOLDER]);
    assert.deepEqual([r.code, r.said, w.looks], [0, [EDIT_SAY.nothingMade], 0]);
    assert.doesNotMatch(EDIT_SAY.nothingMade, PLAIN);
  });
});

describe("the wait never ends early, nor tells of an older version (review of #91, finding 2)", () => {
  const quick = { every: 20, wait: (ms) => new Promise((done) => setTimeout(done, Math.min(ms, 20))) };
  const scaffoldOf = (w, n) => async (ctx, make) => {
    mkdirSync(join(w.dirOf(n), "work"), { recursive: true });
    writeState(w.dirOf(n), { slug: slugOf(n), key: make.key, mode: make.mode, version: 1, title: make.title, name: nameOf(n), madeAt: "2026-12-04T10:00:00-05:00" });
    return { dir: w.dirOf(n), slug: slugOf(n), name: nameOf(n), version: 1, from: FROM, workingCopy: COPY };
  };

  it("marks a new project queued before its queue entry goes", async () => {
    const w = world();
    assert.equal((await reelkit(w, ["start", FOLDER, "reel", "1", "--mode", "lofi", "--yes"])).code, 0);
    const [words] = startedWords(w);
    w.live.clear();
    let made = false;
    const seen = [];
    const scaffold = scaffoldOf(w, 1);
    const alive = w.t.ctx.deps.alive;
    w.t.ctx.deps.alive = (pid) => {
      if (made && queuedOf(w.t.home, ID, () => true).length && !seen.length) seen.push(readState(w.dirOf(1))?.state);
      return alive(pid);
    };
    const ran = await reelkit(w, words, { reelKit: { scaffold: async (...a) => { const r = await scaffold(...a); made = true; return r; }, claude: claudeOf(w), run, ...quick } });
    assert.equal(ran.code, 0, ran.said.join("\n"));
    assert.deepEqual(seen, ["queued"], "a look while the entry goes finds it queued");
  });

  /** A world whose wait calls `change` on each look. */
  function waiting(edits) {
    const w = world({ edits });
    let clock = Date.parse("2026-12-04T10:00:30-05:00");
    w.t.ctx.deps.now = () => clock;
    w.looks = 0;
    w.change = () => {};
    w.t.ctx.deps.wait = async (ms) => {
      clock += ms;
      w.looks++;
      w.change(w.looks);
    };
    return w;
  }

  it("waits on a project its run has marked queued, with no queue entry left, and tells of it once it is made (a guard for the mark the run now writes)", async () => {
    const w = waiting([{ n: 2, mode: "hifi", state: { state: "queued", step: "intake", pid: 7001 } }]);
    w.live.add(7001);
    w.change = (n) => n === 2 && writeState(w.dirOf(2), { ...readState(w.dirOf(2)), state: "storyboard", step: "storyboard" });
    const r = await reelkit(w, ["wait", FOLDER]);
    assert.deepEqual([w.looks, r.said], [2, [`Reel 2 (hi-fi, version 1): ${EDIT_SAY.storyboard}`]]);
  });

  it("never tells of the part's earlier edit when the new one didn't start", async () => {
    const w = waiting([{ n: 2, mode: "lofi", state: { state: "storyboard", step: "storyboard" } }]);
    assert.equal((await reelkit(w, ["start", FOLDER, "reel", "2", "--mode", "lofi", "--yes"])).code, 0);
    w.change = (n) => n === 2 && w.live.clear();
    const r = await reelkit(w, ["wait", FOLDER]);
    assert.deepEqual([r.said, r.forClaude], [[`Reel 2: ${EDIT_SAY.noStart}`], []]);
  });
});

describe("after her go: built, then asked to render (Jason, 4 Dec 2026)", () => {
  const quick = { every: 20, wait: (ms) => new Promise((done) => setTimeout(done, Math.min(ms, 20))) };
  const titleOf = (w) => reread(w.found).name.text;
  const SAID = "Reel 2 (lo-fi, version 1)";
  /** Edit 2 as finalize leaves it: built and ready, its fingerprint recorded. */
  function built(w, more = {}) {
    const dir = w.dirOf(2);
    writeFileSync(join(dir, "edit.py"), `TITLE = "Know your costs"\n`);
    mkdirSync(join(dir, "public"), { recursive: true });
    writeFileSync(join(dir, "public", "index.html"), "<html>the composition</html>\n");
    writeState(dir, { ...readState(dir), state: "ready", job: "finalize", step: "ready", approved: { at: "2026-11-23T10:00:00.000Z" }, fingerprint: compositionFingerprint(dir), ...more });
    return dir;
  }

  it("says her words, with no path, code or command", () => {
    assert.equal(EDIT_SAY.approved("The main video (hi-fi, version 2)"), "Approved: The main video (hi-fi, version 2) is being built, which takes a few minutes. Then you'll be asked whether to render it.");
    assert.equal(EDIT_SAY.builtEdit("main", "hifi", "RK7 upright test"), `Your hi-fi edit of the main video of "RK7 upright test" is built: say "render it" in your BRIMM Video chat to render it.`);
    assert.equal(EDIT_SAY.renderedEdit("main", "hifi", "RK7 upright test"), `Your hi-fi edit of the main video of "RK7 upright test" is rendered: say "hand it off" in your BRIMM Video chat when you're ready.`);
    assert.equal(EDIT_SAY.renderWaiting, "it is waiting for its turn to render: this Mac makes one Reel Kit job at a time.");
    assert.equal(EDIT_SAY.renderingLeft("about 3 minutes"), "it is being rendered: about 3 minutes left.");
    assert.equal(EDIT_SAY.renderingLate, "it is being rendered. It's taking longer than usual: there's no need to do anything.");
    for (const line of [EDIT_SAY.builtSomewhere, EDIT_SAY.renderedSomewhere, EDIT_SAY.builtEdit("reel 2", "lofi", "x"), EDIT_SAY.renderedEdit("reel 2", "lofi", "x")]) assert.doesNotMatch(line, PLAIN, line);
  });

  it("posts a banner when the build after her go is done", async () => {
    const w = world({ edits: [{ n: 2, state: { state: "storyboard", step: "storyboard" } }] });
    assert.equal((await reelkit(w, ["go", FOLDER, slugOf(2)])).code, 0);
    w.live.clear();
    const ran = await reelkit(w, startedWords(w).at(-1), { reelKit: { claude: claudeOf(w), run, ...quick } });
    assert.equal(ran.code, 0, ran.said.join("\n"));
    assert.equal(readState(w.dirOf(2)).state, "ready");
    assert.deepEqual(w.t.notices, [EDIT_SAY.builtEdit("reel 2", "lofi", titleOf(w))]);
  });

  it("says how long a render takes, 10 seconds for each second of video", async () => {
    const w = world({ edits: [{ n: 2 }] });
    built(w);
    const r = await reelkit(w, ["render", FOLDER, slugOf(2)]);
    assert.deepEqual([r.code, r.said], [0, [EDIT_SAY.rendering(SAID), "Rendering takes about 2 minutes for a video this long."]]);
  });

  it("says whether a render waits for its turn or is at work, with the time left, or that it is taking longer", async () => {
    const w = world({ edits: [{ n: 2 }] });
    built(w, { rendering: { pid: 50100, at: "2026-12-04T10:00:00.000Z" } });
    w.live.add(50100);
    // The lock is judged by this Mac's own clock.
    w.t.ctx.deps.now = () => Date.now();
    const status = async () => (await reelkit(w, ["status", FOLDER])).said;
    assert.deepEqual(await status(), [`${SAID}: ${EDIT_SAY.renderWaiting}`], "another job holds the Mac, or none yet");
    mkdirSync(join(macLock(w.t.home), ".."), { recursive: true });
    writeFileSync(macLock(w.t.home), JSON.stringify({ pid: 50100, command: "reelkit render", nonce: "n" }));
    // Reel 2 is about 10 seconds long: under 2 minutes to render. The lock was taken when the render began.
    const began = Date.now() - 20000;
    utimesSync(macLock(w.t.home), began / 1000, began / 1000);
    const [line] = await status();
    assert.match(line, /^Reel 2 \(lo-fi, version 1\): it is being rendered: about [12] minutes? left\.$/);
    // Five minutes on by her chat's clock, the lock as it was: a lock dated before the Mac started counts as none, and a test machine
    // may have started a minute ago.
    w.t.ctx.deps.now = () => Date.now() + 5 * 60000;
    assert.deepEqual(await status(), [`${SAID}: ${EDIT_SAY.renderingLate}`]);
  });

  it("posts a banner when it is rendered", async () => {
    const w = world({ edits: [{ n: 2 }] });
    const dir = built(w, { rendering: { pid: 50000, at: "2026-11-23T10:00:00.000Z" } });
    const render = async (ctx, given) => {
      writeState(given.dir, { ...readState(given.dir), state: "rendered", rendering: undefined });
      return { ok: true, file: join(given.dir, "renders", `${slugOf(2)}-v1.mp4`), why: "" };
    };
    const r = await reelkit(w, ["--now", FOLDER, "render", slugOf(2)], { reelKit: { render } });
    assert.equal(r.code, 0, r.said.join("\n"));
    assert.equal(readState(dir).state, "rendered");
    assert.deepEqual(w.t.notices, [EDIT_SAY.renderedEdit("reel 2", "lofi", titleOf(w))]);
  });

  /** A wait whose looks each call `change`, the clock moved on by each. */
  function waited(w) {
    let clock = w.t.now();
    w.t.ctx.deps.now = () => clock;
    w.looks = 0;
    w.change = () => {};
    w.t.ctx.deps.wait = async (ms) => {
      clock += ms;
      w.looks++;
      w.change(w.looks);
    };
    return w;
  }

  it("waits through the build after her go, and tells her it is built (a guard: go marks the edit queued, as before)", async () => {
    const w = waited(world({ edits: [{ n: 2, state: { state: "storyboard", step: "storyboard" } }] }));
    assert.equal((await reelkit(w, ["go", FOLDER, slugOf(2)])).code, 0);
    w.change = (n) => n === 2 && built(w);
    const r = await reelkit(w, ["wait", FOLDER]);
    assert.deepEqual([w.looks, r.said], [2, [`${SAID}: ${EDIT_SAY.ready}`]]);
  });

  it("waits through a render, and tells her it is rendered", async () => {
    const w = waited(world({ edits: [{ n: 2 }] }));
    built(w);
    assert.equal((await reelkit(w, ["render", FOLDER, slugOf(2)])).code, 0);
    w.change = (n) => n === 3 && writeState(w.dirOf(2), { ...readState(w.dirOf(2)), state: "rendered", rendering: undefined });
    const r = await reelkit(w, ["wait", FOLDER]);
    assert.deepEqual([w.looks, r.said], [3, [`${SAID}: ${EDIT_SAY.rendered}`]]);
  });
});

describe("keeping every take, or cutting retakes and mistakes (Jason, 4 Dec 2026)", () => {
  const quick = { every: 20, wait: (ms) => new Promise((done) => setTimeout(done, Math.min(ms, 20))) };
  const scaffoldOf = (w, n) => async (ctx, make) => {
    mkdirSync(join(w.dirOf(n), "work"), { recursive: true });
    writeState(w.dirOf(n), { slug: slugOf(n), key: make.key, mode: make.mode, version: 1, title: make.title, name: nameOf(n) });
    return { dir: w.dirOf(n), slug: slugOf(n), name: nameOf(n), version: 1, from: FROM, workingCopy: COPY };
  };
  const made = async (w, words) => {
    w.live.clear();
    const ran = await reelkit(w, words, { reelKit: { scaffold: scaffoldOf(w, 1), claude: claudeOf(w), run, ...quick } });
    assert.equal(ran.code, 0, ran.said.join("\n"));
    return readState(w.dirOf(1));
  };

  it("keeps every take unless she asks for retakes and mistakes to be cut, and says which", async () => {
    const w = world();
    const r = await reelkit(w, ["start", FOLDER, "reel", "1", "--mode", "lofi", "--yes"]);
    assert.deepEqual([r.code, r.said.slice(0, 2)], [0, ["Reel 1 is in the queue for a lo-fi Reel Kit edit.", EDIT_SAY.takesKept]]);
    const [words] = startedWords(w);
    assert.ok(!words.includes("cut-retakes"));
    assert.equal((await made(w, words)).takes, "keep");
  });

  it("cuts retakes and mistakes when she asks, and records it on the edit", async () => {
    const w = world();
    const r = await reelkit(w, ["start", FOLDER, "reel", "1", "--mode", "lofi", "--cut-retakes", "--yes"]);
    assert.deepEqual([r.code, r.said.slice(0, 2)], [0, ["Reel 1 is in the queue for a lo-fi Reel Kit edit.", EDIT_SAY.takesCut]]);
    const [words] = startedWords(w);
    assert.equal(words.at(-1), "cut-retakes");
    assert.equal((await made(w, words)).takes, "cut");
  });

  it("says her lines in her words", () => {
    assert.equal(EDIT_SAY.takesKept, "Every take stays in, as you filmed it; only the pauses are trimmed.");
    assert.equal(EDIT_SAY.takesCut, "Retakes and mistakes are cut: only the last clean take of each line stays.");
  });

  it("starts nothing for a start without a yes, whatever it asks of takes", async () => {
    const w = world();
    const r = await reelkit(w, ["start", FOLDER, "reel", "1", "--mode", "lofi", "--cut-retakes"]);
    assert.deepEqual([r.code, w.t.started], [0, []]);
  });
});

describe("the wait follows the edit she acted on, not only the part's newest (review of #93, finding 1)", () => {
  const SLUG2 = "3fa9c1-reel-2-v2";
  const NAME2 = nameOf(2).replace(/v1$/, "v2");
  /** A world with Reel 2's version 1 at its storyboard, and a version 2 beside it, waiting at its own. */
  function twoVersions() {
    const w = world({ edits: [{ n: 2, state: { state: "storyboard", step: "storyboard" } }] });
    const now = reread(w.found);
    const second = entryOf({ key: "reel 2", name: NAME2, mode: "lofi", version: 2, at: "2026-11-24T10:00:00-06:00", machine: "Mac Studio", fromSuggestion: 2, from: FROM, workingCopy: COPY });
    writeFileSync(recordFile(w.found.folder, now.rev + 1), recordText({ ...now, rev: now.rev + 1, app: { ...now.app, projects: [...now.app.projects, second] } }));
    const dir2 = join(episodeWork(w.t.home, FOLDER), NAME2);
    mkdirSync(join(dir2, "storyboard"), { recursive: true });
    writeState(dir2, { slug: SLUG2, key: "reel 2", mode: "lofi", version: 2, title: "Know your costs", name: NAME2, state: "storyboard", step: "storyboard" });
    let clock = w.t.now();
    w.t.ctx.deps.now = () => clock;
    w.looks = 0;
    w.change = () => {};
    w.t.ctx.deps.wait = async (ms) => {
      clock += ms;
      w.looks++;
      w.change(w.looks);
    };
    return w;
  }
  const built = (dir) => {
    writeFileSync(join(dir, "edit.py"), `TITLE = "Know your costs"\n`);
    mkdirSync(join(dir, "public"), { recursive: true });
    writeFileSync(join(dir, "public", "index.html"), "<html>the composition</html>\n");
    writeState(dir, { ...readState(dir), state: "ready", job: "finalize", step: "ready", approved: { at: "2026-11-23T10:00:00.000Z" }, fingerprint: compositionFingerprint(dir) });
  };

  it("waits through the build of version 1 after her go on it, and tells of it", async () => {
    const w = twoVersions();
    assert.equal((await reelkit(w, ["go", FOLDER, slugOf(2)])).code, 0);
    w.change = (n) => n === 2 && built(w.dirOf(2));
    const r = await reelkit(w, ["wait", FOLDER, slugOf(2)]);
    assert.deepEqual([w.looks, r.said, r.forClaude], [2, [`Reel 2 (lo-fi, version 1): ${EDIT_SAY.ready}`], [`${FOR_CLAUDE}${slugOf(2)}`]]);
  });

  it("waits through the render of version 1, and tells of it", async () => {
    const w = twoVersions();
    built(w.dirOf(2));
    assert.equal((await reelkit(w, ["render", FOLDER, slugOf(2)])).code, 0);
    w.change = (n) => n === 3 && writeState(w.dirOf(2), { ...readState(w.dirOf(2)), state: "rendered", rendering: undefined });
    const r = await reelkit(w, ["wait", FOLDER, slugOf(2)]);
    assert.deepEqual([w.looks, r.said], [3, [`Reel 2 (lo-fi, version 1): ${EDIT_SAY.rendered}`]]);
  });

  it("waits through a render again of a flagged edit that failed, and says it failed, with the kept render's moments", async () => {
    const w = twoVersions();
    built(w.dirOf(2));
    const kept = { ...KEPT, name: `${slugOf(2)}-v1`, file: `renders/${slugOf(2)}-v1.mp4`, frames: [0.033, 82.4] };
    writeState(w.dirOf(2), { ...readState(w.dirOf(2)), state: "rendered", renders: [kept], lastRender: { at: kept.at, qa: "passed", why: "", frames: kept.frames } });
    assert.equal((await reelkit(w, ["render", FOLDER, slugOf(2)])).code, 0);
    w.change = (n) => n === 3 && writeState(w.dirOf(2), { ...readState(w.dirOf(2)), rendering: undefined, lastRender: { at: "2026-11-23T12:00:00.000Z", name: `${slugOf(2)}-v2`, qa: "failed", why: "qa" } });
    const r = await reelkit(w, ["wait", FOLDER, slugOf(2)]);
    assert.deepEqual([w.looks, r.said], [3, [`Reel 2 (lo-fi, version 1): ${EDIT_SAY.renderAgainFailed("qa", [0.033, 82.4])}`]]);
  });

  it("says at once when that edit isn't being made, and refuses an edit it doesn't know", async () => {
    const w = twoVersions();
    assert.deepEqual((await reelkit(w, ["wait", FOLDER, slugOf(2)])).said, [EDIT_SAY.nothingMade]);
    assert.deepEqual((await reelkit(w, ["wait", FOLDER, "3fa9c1-reel-9-v1"])).said, [EDIT_SAY.noSuchEdit]);
    assert.equal((await reelkit(w, ["wait", FOLDER, slugOf(2), "more"])).code, 1, "no episode of that name");
  });

  it("says it is still being rendered, not made, when its three hours run out during a render (review of #93, finding 3)", async () => {
    const w = twoVersions();
    built(w.dirOf(2));
    assert.equal((await reelkit(w, ["render", FOLDER, slugOf(2)])).code, 0);
    assert.deepEqual((await reelkit(w, ["wait", FOLDER, slugOf(2)])).said, [EDIT_SAY.stillRendering]);
    assert.deepEqual((await reelkit(w, ["wait", FOLDER])).said, [EDIT_SAY.nothingMade], "the part's newest, version 2, isn't being made");
    // The part's wait says the same of its newest edit, rendering when the three hours run out.
    const one = world({ edits: [{ n: 2 }] });
    built(one.dirOf(2));
    assert.equal((await reelkit(one, ["render", FOLDER, slugOf(2)])).code, 0);
    let clock = one.t.now();
    one.t.ctx.deps.now = () => clock;
    one.t.ctx.deps.wait = async (ms) => {
      clock += ms;
    };
    assert.deepEqual((await reelkit(one, ["wait", FOLDER])).said, [EDIT_SAY.stillRendering]);
    assert.equal(EDIT_SAY.stillRendering, `It's still being rendered after 3 hours. Ask how it's going later: say "how are the Reel Kit edits going?".`);
  });
});
