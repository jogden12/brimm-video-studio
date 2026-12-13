// Long commands run detached (detached.js): one run at a time for an episode, holding its lock, the Mac kept awake, and a
// result file that `status` reads after. Each test has a home folder of its own; keeping awake and starting a program are
// stand-ins. Nothing here starts a program.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { tmpdir, uptime } from "node:os";
import { join } from "node:path";
import { startDetached, startWhenReady, runDetached, resultFile, readResult, runningCommand, runningRun, lockOf, holdsLock, takeEpisodeLock, releaseEpisodeLock } from "../detached.js";
import { isRunning } from "../run.js";

const FOLDER = "2026-10-13 Talk (Mac Studio)";
/** The edit.js of the checkout this code is in, worked out from this file's place: tool/tests/ is beside tool/edit.js. */
const EDIT_JS = fileURLToPath(new URL("../edit.js", import.meta.url));

function setup() {
  const home = mkdtempSync(join(tmpdir(), "brimm-detached-"));
  const awake = [];
  let clock = Date.parse("2026-10-14T12:00:00");
  const opts = { home, folder: FOLDER, keepAwake: (pid) => awake.push(pid), alive: () => false, now: () => (clock += 1000) };
  return { home, awake, opts, done: () => rmSync(home, { recursive: true, force: true }) };
}

describe("a command run detached with a lock of its own", () => {
  it("holds the lock it is given, not the episode's, and runningCommand reads the lock it is asked about", async () => {
    const t = setup();
    const own = join(t.home, "workcopy.lock");
    let during = null;
    const r = await runDetached({ ...t.opts, command: "workcopy", lock: own }, async () => {
      during = [runningCommand(t.home, FOLDER, () => true, own), runningCommand(t.home, FOLDER, () => true)];
      return { ok: true, made: [], failed: [], next: "" };
    });
    assert.equal(r.ok, true);
    assert.deepEqual(during, ["workcopy", ""]);
    assert.equal(runningCommand(t.home, FOLDER, () => true, own), "");
    t.done();
  });
  it("runs beside a run that holds the episode's lock", async () => {
    const t = setup();
    let ran = false;
    await runDetached({ ...t.opts, command: "read", alive: () => true }, async () => {
      const r = await runDetached({ ...t.opts, command: "workcopy", lock: join(t.home, "workcopy.lock"), alive: () => true }, async () => {
        ran = true;
        return { ok: true, made: [], failed: [], next: "" };
      });
      assert.equal(r.ok, true);
      return { ok: true, made: [], failed: [], next: "" };
    });
    assert.equal(ran, true);
    t.done();
  });
});

describe("a command run detached", () => {
  it("runs the work holding the episode's lock, kept awake, and writes its result", async () => {
    const t = setup();
    let held = null;
    const r = await runDetached({ ...t.opts, command: "bring" }, async () => {
      held = runningCommand(t.home, FOLDER, () => true);
      return { ok: true, made: ["Talk.mov"], failed: [], next: 'Say "open Talk" again.' };
    });
    assert.equal(held, "bring");
    assert.deepEqual(t.awake, [process.pid]);
    assert.deepEqual(r, readResult(t.home, FOLDER, "bring"));
    assert.deepEqual({ ...r, started: 0, ended: 0 }, { version: 1, command: "bring", started: 0, ended: 0, ok: true, made: ["Talk.mov"], failed: [], next: 'Say "open Talk" again.' });
    assert.ok(r.ended > r.started);
    assert.equal(existsSync(lockOf(t.home, FOLDER)), false);
    assert.equal(resultFile(t.home, FOLDER, "bring"), join(t.home, "BRIMM Video Work", FOLDER, "bring.result.json"));
    t.done();
  });
  it("starts nothing when another run holds the episode's lock, and says which", async () => {
    const t = setup();
    mkdirSync(join(t.home, "BRIMM Video Work", FOLDER), { recursive: true });
    writeFileSync(lockOf(t.home, FOLDER), JSON.stringify({ pid: 4242, command: "finish" }));
    let ran = false;
    const r = await runDetached({ ...t.opts, command: "bring", alive: (pid) => pid === 4242 }, async () => {
      ran = true;
      return { ok: true, made: [], failed: [], next: "" };
    });
    assert.deepEqual([r, ran, runningCommand(t.home, FOLDER, (pid) => pid === 4242)], [{ running: "finish" }, false, "finish"]);
    t.done();
  });
  it("takes over a lock its run left when it died", async () => {
    const t = setup();
    mkdirSync(join(t.home, "BRIMM Video Work", FOLDER), { recursive: true });
    writeFileSync(lockOf(t.home, FOLDER), JSON.stringify({ pid: 4242, command: "bring" }));
    const r = await runDetached({ ...t.opts, command: "bring" }, async () => ({ ok: true, made: [], failed: [], next: "" }));
    assert.equal(r.ok, true);
    assert.equal(runningCommand(t.home, FOLDER, () => false), "");
    t.done();
  });
  it("writes a result that says what went wrong when the work throws, and lets the lock go", async () => {
    const t = setup();
    const r = await runDetached({ ...t.opts, command: "bring" }, async () => {
      throw Object.assign(new Error("no space left on device"), { code: "ENOSPC" });
    });
    assert.deepEqual([r.ok, r.failed], [false, ["The work stopped (ENOSPC)."]]);
    assert.equal(existsSync(lockOf(t.home, FOLDER)), false);
    assert.deepEqual(readdirSync(join(t.home, "BRIMM Video Work", FOLDER)), ["bring.result.json"]);
    t.done();
  });
  it("is started detached, with the edit.js of the checkout this code is in, not the checkout the settings name, and returns at once", () => {
    const started = [];
    // The settings name another checkout, as on a Mac whose installer was brimm-video's: the run is the second half of a command,
    // so it is the code of the first half.
    startDetached({ settings: { checkout: "/elsewhere/BRIMM video" }, start: (cmd, args) => started.push([cmd, ...args]) }, { command: "bring", folder: FOLDER, args: ["--quiet"] });
    assert.deepEqual(started, [[process.execPath, EDIT_JS, "bring", "--now", FOLDER, "--quiet"]]);
    assert.ok(existsSync(EDIT_JS), "the program it starts is a file that is there");
  });
  it("F3 startWhenReady gives the token after the folder only when it is given one", () => {
    const started = [];
    const ctx = { settings: { checkout: "/elsewhere" }, start: (cmd, args) => started.push([cmd, ...args]) };
    startWhenReady(ctx, FOLDER);
    startWhenReady(ctx, FOLDER, 1700000000000);
    assert.deepEqual(started, [[process.execPath, EDIT_JS, "app", "--when-ready", FOLDER], [process.execPath, EDIT_JS, "app", "--when-ready", FOLDER, "--asked", "1700000000000"]]);
  });
  it("F3 the tag is the run's: it is written into the result whatever the body did, and a body's own copy is not read", async () => {
    for (const how of ["returned", "threw", "early"]) {
      const t = setup();
      const r = await runDetached({ ...t.opts, command: "workcopy", tag: { copy: "reel", asked: 7 } }, async ({ early }) => {
        if (how === "early") early({ ok: true, made: [], failed: [], next: "" });
        if (how === "threw") throw new Error("boom");
        return { ok: how !== "threw", made: [], failed: [], next: "", copy: "main" };
      });
      assert.deepEqual([r.copy, r.asked], ["reel", 7], how);
      assert.deepEqual([readResult(t.home, FOLDER, "workcopy").copy, readResult(t.home, FOLDER, "workcopy").asked], ["reel", 7], how);
      t.done();
    }
    const t = setup();
    const none = await runDetached({ ...t.opts, command: "workcopy" }, async () => ({ ok: true, made: [], failed: [], next: "", copy: "reel" }));
    assert.equal("copy" in none, false);
    t.done();
  });
  it("has no result before it has run, and no running command without a lock", () => {
    const t = setup();
    assert.deepEqual([readResult(t.home, FOLDER, "bring"), runningCommand(t.home, FOLDER, () => true)], [null, ""]);
    t.done();
  });
});

describe("a run's nonce", () => {
  it("is given to the work, and is the one the lock holds, which runningRun names", async () => {
    const t = setup();
    let seen = null;
    await runDetached({ ...t.opts, command: "finish" }, async ({ nonce }) => {
      const held = JSON.parse(readFileSync(lockOf(t.home, FOLDER), "utf8"));
      seen = { nonce, held: held.nonce, at: statSync(lockOf(t.home, FOLDER)).mtimeMs, run: runningRun(t.home, FOLDER, () => true) };
      return { ok: true, made: [], failed: [], next: "" };
    });
    assert.equal(typeof seen.nonce, "string");
    assert.notEqual(seen.nonce, "");
    assert.equal(seen.held, seen.nonce);
    assert.deepEqual(seen.run, { pid: process.pid, command: "finish", nonce: seen.nonce, since: seen.at });
  });
  it("is another one for each run", async () => {
    const t = setup();
    const nonces = [];
    for (let run = 0; run < 2; run++) await runDetached({ ...t.opts, command: "finish" }, async ({ nonce }) => (nonces.push(nonce), { ok: true, made: [], failed: [], next: "" }));
    assert.notEqual(nonces[0], nonces[1]);
  });
  it("is empty for a lock written without one, as an older run's was", () => {
    const t = setup();
    mkdirSync(join(t.home, "BRIMM Video Work", FOLDER), { recursive: true });
    writeFileSync(lockOf(t.home, FOLDER), JSON.stringify({ pid: 4242, command: "finish" }));
    assert.deepEqual(runningRun(t.home, FOLDER, (pid) => pid === 4242), { pid: 4242, command: "finish", nonce: "", since: statSync(lockOf(t.home, FOLDER)).mtimeMs });
    t.done();
  });
});

describe("when a run took its lock", () => {
  it("is the lock's time, which the run wrote it at, as runningRun names it; or null when that cannot be read", () => {
    const t = setup();
    mkdirSync(join(t.home, "BRIMM Video Work", FOLDER), { recursive: true });
    const lock = lockOf(t.home, FOLDER);
    writeFileSync(lock, JSON.stringify({ pid: 4242, command: "read", nonce: "n" }));
    // Taken half a minute ago, on this Mac's own clock: a lock less than a minute old is held without asking `ps` (holdsLock).
    const took = Math.floor(Date.now() / 1000) * 1000 - 30000;
    utimesSync(lock, new Date(took), new Date(took));
    assert.deepEqual(runningRun(t.home, FOLDER, (pid) => pid === 4242), { pid: 4242, command: "read", nonce: "n", since: took });
    // The lock is gone by the time its time is read, as a run that ends just then takes it away: its holder was read, and nothing says
    // it no longer holds it (holdsLock), but its time is not known.
    const ending = (pid) => (rmSync(lock, { force: true }), pid === 4242);
    assert.deepEqual(runningRun(t.home, FOLDER, ending), { pid: 4242, command: "read", nonce: "n", since: null });
    t.done();
  });
});

describe("what the lead's review of PR 11 found in detached runs", () => {
  it("23. lets one run alone take over a dead run's lock, when two find it at once", async () => {
    const t = setup();
    mkdirSync(join(t.home, "BRIMM Video Work", FOLDER), { recursive: true });
    writeFileSync(lockOf(t.home, FOLDER), JSON.stringify({ pid: 4242, command: "finish" }));
    let other = null;
    let release;
    const holding = new Promise((done) => (release = done));
    // While this run looks at the dead run's lock, another run takes it over.
    const alive = (pid) => {
      if (pid === 4242) {
        if (!other) other = runDetached({ ...t.opts, command: "bring", alive: (p) => p !== 4242 }, async () => { await holding; return { ok: true, made: [], failed: [], next: "" }; });
        return false;
      }
      return pid === process.pid;
    };
    let ran = false;
    const mine = await runDetached({ ...t.opts, command: "finish", alive }, async () => {
      ran = true;
      return { ok: true, made: [], failed: [], next: "" };
    });
    assert.deepEqual([mine, ran, runningCommand(t.home, FOLDER, (p) => p === process.pid)], [{ running: "bring" }, false, "bring"]);
    release();
    assert.equal((await other).ok, true);
    assert.equal(existsSync(lockOf(t.home, FOLDER)), false);
    assert.deepEqual(readdirSync(join(t.home, "BRIMM Video Work", FOLDER)), ["bring.result.json"]);
    t.done();
  });
});

describe("a dead run's lock, raced for by several runs", () => {
  it("3. is never held by two runs at once, nor taken from a run that holds it: 4 processes, 50 times", { timeout: 120000 }, async () => {
    const racer = fileURLToPath(new URL("./lock-racer.js", import.meta.url));
    const run = (args) => new Promise((done) => {
      const child = spawn(process.execPath, [racer, ...args], { stdio: ["ignore", "pipe", "pipe"] });
      let out = "";
      let err = "";
      child.stdout.on("data", (d) => (out += d));
      child.stderr.on("data", (d) => (err += d));
      child.on("close", (code) => done({ code, out, err }));
    });
    for (let trial = 1; trial <= 50; trial++) {
      const t = setup();
      const seen = join(t.home, "seen");
      mkdirSync(seen);
      mkdirSync(join(t.home, "BRIMM Video Work", FOLDER), { recursive: true });
      writeFileSync(lockOf(t.home, FOLDER), JSON.stringify({ pid: 4242424, command: "dead" }));
      const ended = await Promise.all([1, 2, 3, 4].map(() => run([t.home, FOLDER, seen])));
      for (const e of ended) assert.equal(e.code, 0, e.err);
      const ran = ended.filter((e) => JSON.parse(e.out).ran).length;
      const wrong = readdirSync(seen).filter((n) => n.startsWith("overlap-") || n.startsWith("lost-"));
      assert.deepEqual(wrong, [], `trial ${trial}: ${wrong.join(", ")}`);
      assert.ok(ran >= 1, `trial ${trial}: no run took the lock`);
      t.done();
    }
  });
});

describe("taking an episode's lock when nothing can be written", () => {
  it("leaves no file of its own behind when its first write fails (the disk full, a file size limit)", () => {
    const t = setup();
    const lock = join(t.home, "episode.lock");
    const detached = new URL("../detached.js", import.meta.url).href;
    // A child process that may write no byte to a file: its takeEpisodeLock throws at its first write, which makes the file first.
    const code = `const { takeEpisodeLock } = await import(process.argv[2]);
try { takeEpisodeLock(process.argv[1], "edit", () => false); console.error("taken"); } catch (e) { console.error(e.code || e.message); }`;
    const script = 'trap "" XFSZ; ulimit -f 0; exec "$0" --input-type=module -e "$1" "$2" "$3"';
    const ran = spawnSync("/bin/sh", ["-c", script, process.execPath, code, lock, detached], { encoding: "utf8" });
    assert.equal(ran.status, 0, ran.stderr);
    assert.match(ran.stderr, /EFBIG|ENOSPC/, "its write failed");
    assert.deepEqual(readdirSync(t.home).filter((name) => name.startsWith("episode.lock")), [], "nothing of the lock's is left");
    t.done();
  });
});

describe("a lock whose run died, its number another process's by now (seam-1, CI-4)", () => {
  /** A process of this test's own, started now: a sleep, which no lock of these tests was taken by. */
  const sleeper = () => spawn("/bin/sleep", ["30"], { stdio: "ignore" });
  const hourAgo = () => new Date(Date.now() - 3600 * 1000);
  const lockAt = (t) => {
    mkdirSync(join(t.home, "BRIMM Video Work", FOLDER), { recursive: true });
    return lockOf(t.home, FOLDER);
  };

  it("is no run at work, and is taken over, when the process at its number started after the lock was taken", () => {
    const t = setup();
    const other = sleeper();
    try {
      const lock = lockAt(t);
      writeFileSync(lock, JSON.stringify({ pid: other.pid, command: "bring", nonce: "left" }));
      utimesSync(lock, hourAgo(), hourAgo());
      assert.equal(runningRun(t.home, FOLDER, isRunning), null);
      assert.equal(runningCommand(t.home, FOLDER, isRunning), "");
      const took = takeEpisodeLock(lock, "bring", isRunning);
      assert.equal(took.taken, true);
      releaseEpisodeLock(lock, took.text);
      // A lock taken by the process at its number, once it ran, is that run's: it is at work, and nothing takes it over.
      writeFileSync(lock, JSON.stringify({ pid: other.pid, command: "bring", nonce: "held" }));
      assert.deepEqual(runningRun(t.home, FOLDER, isRunning), { pid: other.pid, command: "bring", nonce: "held", since: statSync(lock).mtimeMs });
      assert.deepEqual(takeEpisodeLock(lock, "bring", isRunning), { running: "bring" });
    } finally {
      other.kill("SIGKILL");
      t.done();
    }
  });

  it("is no run at work when it was taken before this Mac last started, whatever runs at its number now", () => {
    const t = setup();
    try {
      const lock = lockAt(t);
      writeFileSync(lock, JSON.stringify({ pid: process.pid, command: "bring", nonce: "left" }));
      // Its holder's start can't be read here, so only the boot says the run is gone.
      const unknown = () => null;
      const beforeBoot = new Date(Date.now() - uptime() * 1000 - 5 * 60 * 1000);
      utimesSync(lock, beforeBoot, beforeBoot);
      assert.equal(runningRun(t.home, FOLDER, () => true, lockOf(t.home, FOLDER), unknown), null);
      assert.equal(holdsLock(lock, process.pid, () => true, { startOf: unknown }), false);
      // Taken since the boot, by a process whose start can't be read: held still, as a lock nothing says is dead is.
      const now = new Date();
      utimesSync(lock, now, now);
      assert.equal(holdsLock(lock, process.pid, () => true, { startOf: unknown }), true);
      // A process that is not alive holds nothing; one that answers only EPERM is alive (run.js isRunning).
      assert.equal(holdsLock(lock, process.pid, () => false, { startOf: unknown }), false);
    } finally {
      t.done();
    }
  });

  it("counts a start less than a minute after the lock's time as the holder's, as the clock is stepped", () => {
    const t = setup();
    try {
      const lock = lockAt(t);
      writeFileSync(lock, JSON.stringify({ pid: process.pid, command: "bring" }));
      const at = new Date(Date.parse("2026-10-26T10:00:00"));
      utimesSync(lock, at, at);
      const booted = () => Date.parse("2026-10-25T08:00:00");
      // As `ps -o lstart=` says a start (processStart), in this Mac's own time.
      const started = (lstart) => () => lstart;
      assert.equal(holdsLock(lock, process.pid, () => true, { startOf: started("Mon Oct 26 10:00:30 2026"), bootedAt: booted }), true);
      assert.equal(holdsLock(lock, process.pid, () => true, { startOf: started("Mon Oct 26 10:05:00 2026"), bootedAt: booted }), false);
      assert.equal(holdsLock(lock, process.pid, () => true, { startOf: started("Mon Oct 26 09:00:00 2026"), bootedAt: booted }), true);
    } finally {
      t.done();
    }
  });

  it("asks no process's start of a lock taken less than a minute ago: no start can be a minute after it", () => {
    const t = setup();
    try {
      const lock = lockAt(t);
      writeFileSync(lock, JSON.stringify({ pid: process.pid, command: "bring" }));
      const asked = [];
      const startOf = (pid) => (asked.push(pid), null);
      assert.equal(holdsLock(lock, process.pid, () => true, { startOf }), true);
      assert.deepEqual(asked, []);
      const old = new Date(Date.now() - 5 * 60 * 1000);
      utimesSync(lock, old, old);
      holdsLock(lock, process.pid, () => true, { startOf, bootedAt: () => 0 });
      assert.deepEqual(asked, [process.pid]);
    } finally {
      t.done();
    }
  });

  it("takes away a takeover guard a run that died left, also when its number is another process's by now", () => {
    const t = setup();
    const other = sleeper();
    try {
      const lock = lockAt(t);
      // The dead run's lock, and the guard another run died holding, an hour ago: the sleep at the guard's number is not that run.
      const gone = spawnSync("/usr/bin/true").pid;
      writeFileSync(lock, JSON.stringify({ pid: gone, command: "bring", nonce: "left" }));
      writeFileSync(`${lock}.takeover`, JSON.stringify({ pid: other.pid, command: "bring", nonce: "guard" }));
      utimesSync(`${lock}.takeover`, hourAgo(), hourAgo());
      const took = takeEpisodeLock(lock, "bring", isRunning);
      assert.equal(took.taken, true, JSON.stringify(took));
      releaseEpisodeLock(lock, took.text);
    } finally {
      other.kill("SIGKILL");
      t.done();
    }
  });
});

describe("a runner stopped by a signal (LEFT-1a)", () => {
  it("stops what it started in a session of its own, then ends by that signal, never leaving it running", { timeout: 60000 }, async () => {
    // A detached runner's child (the render, the worker's claude) runs in a session of its own, which the runner's end never reaches:
    // a plain kill of the runner left render.py and its npx waiting for hours. catchStops stops it first; endBy then ends the runner as
    // the signal would have.
    const code = `
      import { spawn } from "node:child_process";
      import { catchStops, endBy } from ${JSON.stringify(new URL("../detached.js", import.meta.url).href)};
      const child = spawn("/bin/sleep", ["600"], { detached: true, stdio: "ignore" });
      const stops = catchStops(() => process.kill(-child.pid, "SIGKILL"));
      child.on("exit", () => {
        stops.off();
        endBy(stops.seen());
      });
      process.stdout.write(child.pid + "\\n");
      setInterval(() => {}, 1000);
    `;
    // A stop that regressed would leave the runner (its piped output and its interval) and its sleep running, and the file waiting
    // on them for ever: each is ended in a finally, and the runner's end has a deadline of its own, so such a change fails here.
    const within = (promise, ms, what) => Promise.race([promise, new Promise((done) => setTimeout(() => done(`no ${what} in ${ms} ms`), ms).unref())]);
    for (const signal of ["SIGTERM", "SIGINT", "SIGHUP"]) {
      const runner = spawn(process.execPath, ["--input-type=module", "-e", code], { stdio: ["ignore", "pipe", "inherit"] });
      const exited = new Promise((done) => runner.once("exit", (c, s) => done(s)));
      let child = 0;
      try {
        child = await within(new Promise((done) => {
          runner.stdout.once("data", (d) => done(Number(String(d).trim())));
          runner.once("exit", () => done(0));
        }), 10000, "child");
        assert.ok(child > 1 && isRunning(child), "the runner started its child");
        runner.kill(signal);
        assert.equal(await within(exited, 10000, "end"), signal, "it ended by the signal, as it would have");
        for (let i = 0; i < 100 && isRunning(child); i++) await new Promise((r) => setTimeout(r, 20));
        assert.ok(!isRunning(child), `${signal}: what it started went first`);
      } finally {
        // Never pid 1 or below: 0 and below would be this run's whole process group.
        if (Number.isInteger(child) && child > 1) {
          try {
            process.kill(-child, "SIGKILL");
          } catch {
            // gone already
          }
        }
        runner.kill("SIGKILL");
        runner.stdout.destroy();
      }
    }
  });
});
