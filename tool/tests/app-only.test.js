// What the scripts only the app runs share (tool/app-only.js; spec 2026-12-16-library-window-design 5.11, plan 2026-12-22-library-window-l4b, Task 2):
// how each is kept from her chat, the lines in and out, the stop, the one video a request names, when it may be used, whether a check of it
// is still owed, and every line they can say. Each test is in a made-up home of its own (episodes.js, library-world.js), with a stand-in for the
// process table and the signals; the scripts themselves (cloud.js, copyout.js, trash.js) have tests of their own. No test here reads this Mac's own
// table: a claude is above this process when Claude runs the suite, and none is when Jason does.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { EventEmitter } from "node:events";
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { PassThrough } from "node:stream";
import { fileURLToPath } from "node:url";
import { addMain } from "../add.js";
import { FILES_WORDS, appMain, mayUse, pendingState, videoOf } from "../app-only.js";
import { UPDATING, UPDATING_HOLD_MS, UPDATING_UNTOLD, markUpdating } from "../busy.js";
import { lockOf, takeEpisodeLock } from "../detached.js";
import { atWorkOn, editMain, episodeAt, episodeAtForTest, takeAnswerLock, unsureNow } from "../edit.js";
import { acceptRev, layoutOf, readEpisode, recordFile, recordText, writeEpisode } from "../episode.js";
import { PENDING_KINDS, removePending, writePending } from "../filing.js";
import { enqueue } from "../reel-kit-worker.js";
import { episodeWork, pendingFolder, settingsFile } from "../settings.js";
import { underClaude } from "../under-claude.js";
import { workCopyLockOf } from "../workcopy.js";
import { ID, episodeAs, setup } from "./episodes.js";
import { idOf, manyVideos, snapshotOf } from "./library-world.js";
import { watched } from "./watched-fs.js";

const TOOL = join(dirname(fileURLToPath(import.meta.url)), "..");
const APPROVAL = JSON.parse(readFileSync(new URL("./fixtures/library-words.json", import.meta.url), "utf8"));
const MAC = "Mac Studio";
const LAPTOP = "Sallie's laptop";
/** What stands for a client's name: it is in titles, file names and errors here, and nothing the scripts say may hold it. */
const MARKER = "ZZCLIENTZZ";
const REQUEST = { id: ID };

/** Lines of the process table as `ps` gives them, for a stand-in. */
const START = "Thu Dec 17 09:00:00 2026";
const tableOf = (...rows) => () => [...rows.map(([pid, ppid, args]) => `${String(pid).padStart(5)} ${String(ppid).padStart(5)} ${START} ${args}`), ""].join("\n");
const LAUNCHD = [1, 0, "/sbin/launchd"];
/** This process under the app, as the window starts a script; and under a chat, whose claude is above it. */
const noClaude = tableOf(LAUNCHD, [500, 1, "/Applications/BRIMM Video Studio.app/Contents/MacOS/BRIMM Video Studio"], [process.pid, 500, "node cloud.js down"]);
const claudeAboveTable = tableOf(LAUNCHD, [500, 1, "/usr/local/bin/claude --print"], [501, 500, "/bin/zsh -c node cloud.js down"], [process.pid, 501, "node cloud.js down"]);

/** `running`, or a failure when it has not ended in 20 s: a script here ends in milliseconds, and one that never does would hold up the whole suite. */
function inTime(running) {
  let timer;
  const late = new Promise((resolve, reject) => (timer = setTimeout(() => reject(new Error("the script did not end in 20 s")), 20000)));
  return Promise.race([running, late]).finally(() => clearTimeout(timer));
}

/** `main(argv, given)` run in this process as the app runs a script: `line` is written to its stdin, which is left open, as the app leaves it (with
    `before`, that is called in place of the line). `onLine(value, { stdin, signals })` is called as each line is said. Gives its code, its stdout and
    stderr, its lines read as JSON, the last of them, whether its stdin was ever read, and how many handlers it left on the signals. */
async function ran(main, argv, { home, env = {}, deps = {}, line = JSON.stringify(REQUEST), before = null, onLine = () => {}, stdout: given = null } = {}) {
  const stdin = new PassThrough();
  const signals = new EventEmitter();
  const [out, err, lines] = [[], [], []];
  const stdout = given || {
    write: (chunk) => {
      out.push(String(chunk));
      for (const one of String(chunk).split("\n").filter(Boolean)) {
        lines.push(JSON.parse(one));
        onLine(lines.at(-1), { stdin, signals });
      }
      return true;
    }
  };
  const realErr = process.stderr.write;
  const realError = console.error;
  process.stderr.write = (chunk) => (err.push(String(chunk)), true);
  console.error = (...args) => err.push(args.join(" "));
  try {
    const running = main(argv, { home, env, stdin, stdout, deps: { signals, ...deps } });
    if (before) before({ stdin, signals });
    else stdin.write(`${line}\n`);
    const code = await inTime(running);
    const left = signals.listenerCount("SIGTERM") + signals.listenerCount("SIGINT");
    return { code, out: out.join(""), err: err.join(""), lines, last: lines.at(-1) ?? null, readStdin: stdin.readableFlowing !== null, left };
  } finally {
    process.stderr.write = realErr;
    console.error = realError;
  }
}

/** appMain with `verbs`, run so in the home of `t` (another with `home`), with no claude above it unless `deps` or `env` says there is one. */
const appOn = (t, verbs, argv, { deps = {}, ...more } = {}) =>
  ran((words, given) => appMain(words, { verbs, ...given }), argv, { home: t.home, ...more, deps: { ...t.ctx.deps, ps: noClaude, ...deps } });

const DONE = Object.freeze({ ok: true, code: "done", words: "Copied Talk 1." });
/** A verb that writes down what it was given each time it is called, and gives `answer`. */
function verbOf(answer = DONE) {
  const calls = [];
  const verb = async (given) => {
    calls.push(given);
    return answer;
  };
  return Object.assign(verb, { calls });
}
/** The last line for `answer`, as a script says it. */
const doneLine = ({ ok, code, words }) => ({ files: 1, event: "done", ok, code, words });

describe("how a script is kept from her chat", () => {
  const nothing = { code: 2, out: "", err: "", readStdin: false, left: 0, called: 0 };
  const short = ({ code, out, err, readStdin, left }, go) => ({ code, out, err, readStdin, left, called: go.calls.length });

  it("ends 2 under Claude exactly as add.js does, saying nothing, before it reads its stdin or anything on the Mac", async () => {
    const t = setup();
    const before = [snapshotOf(t.home), snapshotOf(t.root)];
    let asked = 0;
    const counted = (table) => () => ((asked += 1), table());
    for (const [why, more, reads] of [
      ["Claude Code's own word in the environment, which alone answers", { env: { CLAUDECODE: "1" }, deps: { ps: counted(noClaude) } }, 0],
      ["a claude above it in the process chain, once a command has taken CLAUDECODE out", { deps: { ps: counted(claudeAboveTable) } }, 1]
    ]) {
      asked = 0;
      const go = verbOf();
      const { result, calls } = await watched(() => appOn(t, { go }, ["go"], more), { names: ["readFileSync", "readdirSync", "statSync", "lstatSync", "openSync"] });
      assert.deepEqual(short(result, go), nothing, why);
      assert.deepEqual(calls.filter(({ path }) => path.startsWith(t.dir)), [], `${why}: neither the settings nor an episode is looked at`);
      assert.equal(asked, reads, `${why}: the table is read ${reads ? "once" : "for nothing"}`);
      // add.js, given the same, ends the same: one rule (under-claude.js) for every script only the app runs.
      const add = await ran(addMain, ["add"], { home: t.home, ...more });
      assert.deepEqual([add.code, add.out, add.err, add.readStdin], [2, "", "", false], `add.js: ${why}`);
    }
    assert.deepEqual([snapshotOf(t.home), snapshotOf(t.root)], before);
    t.done();
  });

  it("ends 2 the same way when whether a claude is above it cannot be told", async () => {
    // In the open lock's sandbox `ps` cannot be run, and a command can take CLAUDECODE out of its own environment: under-claude.js lets that
    // through, as add.js does, so appMain asks first. A table this process is not in, or that does not lead up to launchd, tells no more.
    assert.equal(underClaude({}, { ps: () => null }), false, "the rule add.js asks lets a table that cannot be read through");
    const t = setup();
    for (const [why, ps] of Object.entries({
      "it cannot be read": () => null,
      "reading it throws": () => {
        throw new Error(MARKER);
      },
      "it is empty": () => "",
      "it is no table": () => 0,
      "this process is not in it": tableOf(LAUNCHD, [500, 1, "/usr/local/bin/node"]),
      "it does not lead up to launchd": tableOf(LAUNCHD, [process.pid, 500, "node cloud.js down"]),
      "a claude is in it, above a gap": tableOf(LAUNCHD, [500, 499, "/usr/local/bin/claude --print"], [process.pid, 500, "node cloud.js down"])
    })) {
      const go = verbOf();
      assert.deepEqual(short(await appOn(t, { go }, ["go"], { deps: { ps } }), go), nothing, why);
    }
    t.done();
  });

  it("asks for the process table once, and runs when no claude is above it", async () => {
    const t = setup();
    const go = verbOf();
    let asked = 0;
    const r = await appOn(t, { go }, ["go"], { deps: { ps: () => ((asked += 1), noClaude()) } });
    assert.deepEqual([r.code, go.calls.length, asked, r.lines], [0, 1, 1, [doneLine(DONE)]]);
    t.done();
  });

  it("is started by nothing her chat runs: edit.js imports neither app-only.js nor a script only the app runs, and names none as a program to start", () => {
    const seen = new Set();
    const named = [];
    const walk = (file) => {
      if (seen.has(file)) return;
      seen.add(file);
      const text = readFileSync(join(TOOL, file), "utf8");
      // A comment may name one, and starts none.
      const code = text.replace(/^\s*\/\*[\s\S]*?\*\//gm, "").replace(/(^|\s)\/\/.*$/gm, "$1");
      if (/["'`](?:[^"'`\n]*\/)?(?:app-only|add|cloud|copyout|trash|dropdelete)\.js["'` ]/.test(code)) named.push(file);
      for (const [, path] of text.matchAll(/(?:from|import|import\()\s*"(\.{1,2}\/[^"]+\.m?js)"/g)) walk(join(dirname(file), path));
    };
    walk("edit.js");
    assert.ok(seen.size > 100, `${seen.size} modules were followed`);
    assert.deepEqual(["app-only.js", "add.js", "cloud.js", "copyout.js", "trash.js", "dropdelete.js"].filter((name) => seen.has(name)), []);
    assert.deepEqual(named, []);
  });

  it("starts nothing when it, or edit.js, is only imported, nor when it is run by itself: it has no verb of its own", () => {
    const t = setup();
    const before = snapshotOf(t.home);
    const imported = (name) => ["--input-type=module", "-e", `await import(${JSON.stringify(new URL(`../${name}`, import.meta.url).href)})`, "down"];
    for (const [why, args] of Object.entries({ "edit.js, imported": imported("edit.js"), "app-only.js, imported": imported("app-only.js"), "app-only.js, run": [join(TOOL, "app-only.js"), "down"] })) {
      const r = spawnSync(process.execPath, args, { env: { HOME: t.home, PATH: process.env.PATH }, input: `${JSON.stringify(REQUEST)}\n`, encoding: "utf8", timeout: 20000 });
      assert.deepEqual([r.status, r.stdout, r.stderr], [0, "", ""], why);
    }
    assert.deepEqual(snapshotOf(t.home), before);
    t.done();
  });
});

describe("a script in a process of its own, as the app starts one", () => {
  /** A script with the one verb `go`, which waits for a stop when its request says so, in `t`'s folder; its end is add.js's own (isMain left out). With a
      stand-in for the process table, no claude in it. */
  function scriptIn(t) {
    const file = join(t.dir, "script.mjs");
    const table = `[1, 0, "/sbin/launchd"], [process.pid, 1, "node script.mjs go"]`;
    writeFileSync(file, `import { appMain } from ${JSON.stringify(new URL("../app-only.js", import.meta.url).href)};
const ps = () => [${table}].map((row) => \`\${row[0]} \${row[1]} ${START} \${row[2]}\`).join("\\n");
const go = async ({ request, tell, stop }) => {
  tell({ done: 0, total: 1, words: "Copying" });
  if (request.wait) await new Promise((resolve) => stop.on(resolve));
  return { ok: !stop.stopping, code: stop.stopping ? "stopped" : "done", words: request.id };
};
appMain(process.argv.slice(2), { verbs: { go }, deps: { ps } }).then((code) => {
  process.exitCode = code;
  process.stdin.destroy();
});
`);
    return file;
  }
  /** The script `file` run for real, `line` written to its stdin, which is left open; `heard(child)` is called at the first thing it prints. */
  const runOf = (t, file, line, { env = {}, heard = () => {} } = {}) => new Promise((resolve) => {
    const child = spawn(process.execPath, [file, "go"], { env: { HOME: t.home, BRIMM_VIDEO_HOME: t.home, PATH: process.env.PATH, ...env }, stdio: ["pipe", "pipe", "pipe"], timeout: 60000, killSignal: "SIGKILL" });
    let [out, err] = ["", ""];
    // A script that ends before it reads its stdin closes the pipe under the write.
    child.stdin.on("error", () => {});
    child.stdout.on("data", (data) => {
      if (out === "") heard(child);
      out += data;
    });
    child.stderr.on("data", (data) => (err += data));
    child.on("close", (code, signal) => resolve({ code, signal, out, err }));
    child.stdin.write(`${JSON.stringify(line)}\n`);
  });
  const lines = (...all) => all.map((one) => `${JSON.stringify(one)}\n`).join("");
  const STEP = { files: 1, event: "progress", done: 0, total: 1, words: "Copying" };

  it("ends by itself once its last line is said, though the app leaves its stdin open, and once the app closes it", async () => {
    const t = setup();
    const file = scriptIn(t);
    assert.deepEqual(await runOf(t, file, { id: ID }), { code: 0, signal: null, out: lines(STEP, { files: 1, event: "done", ok: true, code: "done", words: ID }), err: "" });
    const stopped = await runOf(t, file, { id: ID, wait: true }, { heard: (child) => child.stdin.end() });
    assert.deepEqual(stopped, { code: 0, signal: null, out: lines(STEP, { files: 1, event: "done", ok: false, code: "stopped", words: ID }), err: "" });
    t.done();
  });

  it("ends 2 under Claude, with nothing on either stream", async () => {
    const t = setup();
    assert.deepEqual(await runOf(t, scriptIn(t), { id: ID }, { env: { CLAUDECODE: "1" } }), { code: 2, signal: null, out: "", err: "" });
    t.done();
  });
});

describe("a script's verb and its home", () => {
  it("ends 2, saying nothing and reading nothing, for a verb it does not have, more than one word or none", async () => {
    const t = setup();
    for (const argv of [["nope"], [], ["go", "more"], ["Go"], ["toString"], ["__proto__"], ["constructor"]]) {
      const go = verbOf();
      const r = await appOn(t, { go }, argv);
      assert.deepEqual([r.code, r.out, r.err, r.readStdin, go.calls.length], [2, "", "", false, 0], argv.join(" "));
    }
    t.done();
  });

  it("ends 2 for a home that is not a whole path, naming nothing, and works in the one BRIMM_VIDEO_HOME names", async () => {
    const t = setup();
    for (const env of [{ BRIMM_VIDEO_HOME: `${MARKER}/home` }, { BRIMM_VIDEO_HOME: "" }, { HOME: MARKER }]) {
      const go = verbOf();
      const r = await appOn(t, { go }, ["go"], { home: undefined, env });
      assert.deepEqual([r.code, r.out, r.err, r.readStdin, go.calls.length], [2, "", "", false, 0], JSON.stringify(env));
    }
    const go = verbOf();
    const r = await appOn(t, { go }, ["go"], { home: undefined, env: { BRIMM_VIDEO_HOME: t.home, HOME: "/nowhere/at/all" } });
    assert.deepEqual([r.code, go.calls.map(({ ctx }) => [ctx.home, ctx.root, ctx.machine])], [0, [[t.home, t.root, MAC]]]);
    t.done();
  });
});

describe("the lines in and out", () => {
  it("gives the verb its request, this Mac's context, its deps and a stop, and says each step and then the last line", async () => {
    const t = setup();
    let given = null;
    const go = async (all) => {
      given = all;
      // What a verb's helpers say to a person's Terminal (ctx.say) is never a line of a script's.
      all.ctx.say(MARKER);
      all.tell({ done: 1, total: 4, words: "Copying Talk 1 · 1 of 4 MB", path: MARKER });
      all.tell({ done: 4, total: 4, words: "Copying Talk 1 · 4 of 4 MB" });
      return { ...DONE, path: MARKER };
    };
    const before = [snapshotOf(t.home), snapshotOf(t.root)];
    const r = await appOn(t, { go }, ["go"], { line: `{"id":"${ID}","what":"final"}` });
    assert.equal(r.code, 0);
    assert.deepEqual([snapshotOf(t.home), snapshotOf(t.root)], before, "nothing is written but what a verb writes");
    assert.deepEqual(r.lines, [
      { files: 1, event: "progress", done: 1, total: 4, words: "Copying Talk 1 · 1 of 4 MB" },
      { files: 1, event: "progress", done: 4, total: 4, words: "Copying Talk 1 · 4 of 4 MB" },
      { files: 1, event: "done", ok: true, code: "done", words: "Copied Talk 1." }
    ]);
    // One line each, in the order the plan writes the fields in, and nothing the verb added.
    assert.equal(r.out, `${r.lines.map((one) => JSON.stringify(one)).join("\n")}\n`);
    assert.deepEqual([r.err, t.said()], ["", ""]);
    assert.deepEqual(Object.keys(given).sort(), ["ctx", "deps", "request", "stop", "tell"]);
    assert.deepEqual([given.request, given.ctx.home, given.ctx.root, given.ctx.machine, given.stop.stopping], [{ id: ID, what: "final" }, t.home, t.root, MAC, false]);
    assert.equal(given.deps.ps, noClaude);
    // A step told late, once the last line is said, is not said after it.
    given.tell({ done: 4, total: 4, words: "Copying Talk 1 · 4 of 4 MB" });
    assert.equal(r.lines.length, 3);
    t.done();
  });

  it("ends 0 for an answer that is a refusal too: its last line says it", async () => {
    const t = setup();
    const no = { ok: false, code: "not-now", words: FILES_WORDS["not-now"]("") };
    const r = await appOn(t, { go: verbOf(no) }, ["go"]);
    assert.deepEqual([r.code, r.lines], [0, [doneLine(no)]]);
    t.done();
  });

  it("says each as one line, whatever a video's name holds", async () => {
    const t = setup();
    const name = "Talk 1\u2028the\u0085sequel\u2029\n\"part 2\"";
    const answer = { ok: true, code: "done", words: FILES_WORDS.copy.done(name) };
    const r = await appOn(t, { go: verbOf(answer) }, ["go"]);
    assert.deepEqual([r.lines, r.out.match(/[\n\u0085\u2028\u2029]/g)], [[doneLine(answer)], ["\n"]]);
    t.done();
  });

  it("prints one line, its own, for a verb marked one, with no step", async () => {
    const t = setup();
    const look = Object.assign(async ({ tell }) => {
      tell({ done: 1, total: 1, words: "Copying" });
      return { title: "Move Talk 1 to the Trash?", keys: ["a", "b"] };
    }, { one: true });
    const r = await appOn(t, { look }, ["look"]);
    assert.deepEqual([r.code, r.out], [0, '{"files":1,"title":"Move Talk 1 to the Trash?","keys":["a","b"]}\n']);
    t.done();
  });

  it("answers with busy.js's own line while an update is under way, and starts nothing", async () => {
    const t = setup();
    assert.equal(markUpdating({ home: t.home, now: t.now() }), true);
    const go = verbOf();
    const look = Object.assign(verbOf({ title: "" }), { one: true });
    const r = await appOn(t, { go, look }, ["go"]);
    assert.deepEqual([r.code, r.lines, go.calls.length], [0, [doneLine({ ok: false, code: "updating", words: UPDATING })], 0]);
    const one = await appOn(t, { go, look }, ["look"]);
    assert.deepEqual([one.code, one.lines, look.calls.length], [0, [{ files: 1, error: { code: "updating", words: UPDATING } }], 0]);
    // A marker the app stopped writing lapses, as it does for every command.
    const later = await appOn(t, { go }, ["go"], { deps: { now: () => t.now() + UPDATING_HOLD_MS } });
    assert.deepEqual([later.code, later.last, go.calls.length], [0, doneLine(DONE), 1]);
    t.done();
  });

  it("answers so too when whether one is under way cannot be told", { skip: process.getuid?.() === 0 && "root reads a folder that is shut" }, async () => {
    const t = setup();
    const support = dirname(settingsFile(t.home));
    const go = verbOf();
    chmodSync(support, 0o000);
    try {
      const r = await appOn(t, { go }, ["go"]);
      assert.deepEqual([r.code, r.last, go.calls.length], [0, doneLine({ ok: false, code: "updating", words: UPDATING_UNTOLD }), 0]);
    } finally {
      chmodSync(support, 0o755);
    }
    t.done();
  });

  it("ends 1 with no last line, on either stream, for a fault: a verb that throws, or an answer that is none", async () => {
    const t = setup();
    const boom = () => {
      throw Object.assign(new Error(`ENOENT: no such file, open '/x/${MARKER}.mov'`), { code: "ENOENT", path: `/x/${MARKER}.mov` });
    };
    const verbs = {
      throws: async () => boom(),
      "throws at once": () => boom(),
      "throws part way": async ({ tell }) => {
        tell({ done: 1, total: 2, words: "Copying Talk 1 · 1 of 2 MB" });
        await null;
        boom();
      },
      nothing: async () => {},
      "no words": verbOf({ ok: true, code: "done" }),
      "no code": verbOf({ ok: true, words: "Copied." }),
      "ok that is no yes or no": verbOf({ ok: "yes", code: "done", words: "Copied." }),
      "a list": verbOf([DONE]),
      "one, with nothing": Object.assign(verbOf(null), { one: true }),
      "one, with a list": Object.assign(verbOf([DONE]), { one: true }),
      "one, that cannot be written": Object.assign(verbOf({ bytes: 1n }), { one: true })
    };
    for (const name of Object.keys(verbs)) {
      const r = await appOn(t, verbs, [name]);
      assert.equal(r.code, 1, name);
      assert.deepEqual(r.lines, name === "throws part way" ? [{ files: 1, event: "progress", done: 1, total: 2, words: "Copying Talk 1 · 1 of 2 MB" }] : [], name);
      assert.equal(`${r.out}${r.err}${t.said()}`.includes(MARKER), false, name);
      assert.deepEqual([r.err, r.left], ["", 0], name);
    }
    t.done();
  });

  it("ends 1, saying nothing, for a line that is no request, and when this Mac's settings cannot be read", async () => {
    const t = setup();
    for (const line of [`not JSON ${MARKER}`, "[1]", "5", '"x"', '{"id":']) {
      const go = verbOf();
      const r = await appOn(t, { go }, ["go"], { line });
      assert.deepEqual([r.code, r.out, r.err, go.calls.length], [1, "", "", 0], line);
    }
    rmSync(settingsFile(t.home));
    const go = verbOf();
    const r = await appOn(t, { go }, ["go"]);
    assert.deepEqual([r.code, r.out, r.err, go.calls.length], [1, "", "", 0]);
    t.done();
  });

  it("carries on to its end when the app has gone and its stdout is broken", async () => {
    const t = setup();
    // A pipe whose reader has gone gives an EPIPE as an error event after the write; a stream that has ended may throw at once.
    for (const throws of [false, true]) {
      const stdout = new EventEmitter();
      const gone = () => Object.assign(new Error("write EPIPE"), { code: "EPIPE" });
      stdout.write = () => {
        if (throws) throw gone();
        setImmediate(() => stdout.emit("error", gone()));
        return false;
      };
      let ended = false;
      const go = async ({ tell }) => {
        tell({ done: 1, total: 2, words: "Copying Talk 1 · 1 of 2 MB" });
        await new Promise((resolve) => setTimeout(resolve, 5));
        ended = true;
        return DONE;
      };
      const r = await appOn(t, { go }, ["go"], { stdout });
      await new Promise((resolve) => setTimeout(resolve, 5));
      assert.deepEqual([r.code, ended, r.err], [0, true, ""], String(throws));
    }
    t.done();
  });
});

describe("a stop", () => {
  /** Each way the app, or the Mac, stops a script. */
  const WAYS = {
    "a cancel line": ({ stdin }) => stdin.write('{"cancel":true}\n'),
    "the end of stdin, as the app quits or crashes": ({ stdin }) => stdin.end(),
    "stdin breaking": ({ stdin }) => stdin.destroy(new Error(MARKER)),
    SIGTERM: ({ signals }) => signals.emit("SIGTERM"),
    SIGINT: ({ signals }) => signals.emit("SIGINT")
  };

  it("sets the verb's stop, whichever way it comes, and leaves what is said of it to the verb", async () => {
    const t = setup();
    const stopped = { ok: false, code: "stopped", words: FILES_WORDS.down.stopped("Talk 1") };
    for (const [way, stopIt] of Object.entries(WAYS)) {
      const seen = [];
      const go = async ({ stop, tell }) => {
        const fails = () => {
          throw new Error(MARKER);
        };
        seen.push(stop.stopping);
        // Each is called once, though one of them sets the stop again; one that was taken off is not; and one that throws keeps no other from being called.
        stop.on(() => seen.push("taken off"))();
        stop.on(fails);
        stop.on(() => seen.push("once") < 9 && stop.set());
        const heard = new Promise((resolve) => stop.on(resolve));
        tell({ done: 0, total: 1, words: "Bringing it from Dropbox · 0 of 1 MB" });
        await heard;
        seen.push(stop.stopping);
        // Asked once the stop has come, it calls at once, and one that throws is nothing to the verb.
        stop.on(fails);
        stop.on(() => seen.push("at once"));
        return stopped;
      };
      const r = await appOn(t, { go }, ["go"], { onLine: (line, world) => line.event === "progress" && stopIt(world) });
      assert.deepEqual(seen, [false, "once", true, "at once"], way);
      assert.deepEqual([r.code, r.last, r.err, r.left], [0, doneLine(stopped), "", 0], way);
    }
    t.done();
  });

  it("is not made by any other line the app sends, and is by a cancel that comes after them", async () => {
    const t = setup();
    const others = '{"cancel":false}\n{"id":"x"}\nnot JSON\n\n';
    const go = async ({ stop, tell }) => {
      const heard = new Promise((resolve) => stop.on(resolve));
      tell({ done: 0, total: 2, words: "Copying" });
      await new Promise((resolve) => setTimeout(resolve, 5));
      const after = [stop.stopping];
      tell({ done: 1, total: 2, words: "Copying" });
      await heard;
      return { ...DONE, code: String([...after, stop.stopping]) };
    };
    const r = await appOn(t, { go }, ["go"], { onLine: (line, { stdin }) => line.event === "progress" && stdin.write(line.done === 0 ? others : '{"cancel":true}\n') });
    assert.equal(r.last.code, "false,true");
    t.done();
  });

  it("ends the script at once when it comes before any request, starting nothing", async () => {
    const t = setup();
    const words = FILES_WORDS.copy.stopped;
    for (const [way, before] of Object.entries(WAYS)) {
      const go = verbOf();
      const look = Object.assign(verbOf({ title: "" }), { one: true });
      const r = await appOn(t, { go, look }, ["go"], { before });
      assert.deepEqual([r.code, r.lines, go.calls.length, r.err, r.left], [0, [doneLine({ ok: false, code: "stopped", words })], 0, "", 0], way);
      const one = await appOn(t, { go, look }, ["look"], { before });
      assert.deepEqual([one.code, one.lines, look.calls.length], [0, [{ files: 1, error: { code: "stopped", words } }], 0], way);
    }
    t.done();
  });
});

// The videos the scripts are asked about. Each is kept on this Mac (layout 6, `local`) unless a case says otherwise.
const AT = "2026-10-20T08:00:00-05:00";
const ANSWERED = { state: "answered", guess: null, seen: "", came: "camera", by: MAC, on: MAC, at: AT, private: "no" };
const MARK = { marked: AT, on: MAC, teachings: null, cleared: null };
const CLEARED = { ...MARK, cleared: { at: "2026-10-20T09:00:00-05:00", on: MAC, to: "finished", confirmed: "dialog" } };
const SESSION = { kind: "session", answer: { ...ANSWERED, private: "yes" }, name: { text: `${MARKER} coaching`, placeholder: false }, session: MARK };
const HERE = { version: 6, local: { on: MAC } };
const ARCHIVED = { at: "2026-10-20T12:00:00-05:00" };

/** The n-th video of the made-up Mac of `t`, "Talk <n>", answered and kept on this Mac, with `over` laid over its record: { id, name, folder, record }. */
function video(t, n, over = {}) {
  const text = `Talk ${n}`;
  const id = `e-20261014-c1000${n}`;
  const at = `2026-10-14T10:0${n}:00-05:00`;
  const found = episodeAs(t, { id, name: `2026-10-14 ${text} (${MAC})`, record: {
    kind: "raw", answer: ANSWERED, reading: { kind: "raw", model: "m", at: AT, on: MAC, account: "a", outcome: "read" }, name: { text, placeholder: false },
    label: `Video of 14 Oct, 10:0${n} (${MAC})`, video: { file: `${MARKER} ${n}.mov`, bytes: 300, seconds: 60, recorded: "2026-10-14", recordedFrom: "video" },
    imported: { on: MAC, at }, files: {}, ...HERE, ...over } });
  return { id, ...found };
}
/** `record`'s next revision written over `found`, `over` laid over it, as another Mac or a command here writes one. */
function changed(found, over) {
  const { record } = readEpisode(found.folder);
  const next = { ...record, ...over, rev: record.rev + 1 };
  writeFileSync(recordFile(found.folder, next.rev), recordText({ ...next, version: Math.max(next.version, layoutOf(next)) }));
}
/** `found`'s next revision written over it by this Mac, as a command here writes one (episode.js writeEpisode): this Mac notes the rev in
    written.json, so that it can tell should Dropbox take it away. */
function changedHere(t, found, over) {
  const { record } = readEpisode(found.folder);
  writeEpisode(found.folder, { ...record, ...over }, { expectRev: record.rev, writeText: (to, text) => writeFileSync(to, text, { flag: "wx" }), writer: { commit: "c709b57", on: MAC }, home: t.home });
}
/** The record file numbered `rev` of `found`, holding `record` cut in half, as while Dropbox brings it over. */
const cutInHalf = (found, rev, record) => {
  const text = recordText({ ...record, rev });
  writeFileSync(recordFile(found.folder, rev), text.slice(0, Math.floor(text.length / 2)));
};
/** The context of `t` in which Dropbox has not brought `paths` whole to this Mac. */
const notWhole = (t, ...paths) => ({ ...t.ctx, isWhole: (path) => !paths.includes(path) });
/** The library's row of each video, by its id, as the window is given them. */
async function rowsOf(t) {
  const said = [];
  assert.equal(await editMain(["library"], { ...t.ctx.deps, settings: { ...t.ctx.settings, import: "light", drop: "Drop", handoffVersion: 2 }, say: (line) => said.push(line) }), 0);
  return Object.fromEntries(JSON.parse(said[0]).videos.map((row) => [row.id, row]));
}
const GONE = { code: "gone" };
const NOT_NOW = { code: "not-now" };

describe("videoOf: the one video a request names", () => {
  it("finds it by its exact id alone, never by its words, its label, its folder or part of its id", () => {
    const t = setup();
    const one = video(t, 1);
    episodeAs(t, { id: "e-20261015-ab12cd", name: `2026-10-15 Talk 2 (${MAC})`, record: { kind: "raw", answer: ANSWERED, name: { text: "Talk 2", placeholder: false }, ...HERE } });
    // An import that has not finished: a folder with no record in it, so with no id.
    mkdirSync(join(t.ctx.episodes, `2026-10-16 Talk 3 (${MAC})`));
    const got = videoOf(t.ctx, one.id);
    assert.deepEqual(Object.keys(got), ["found", "read", "record", "name", "gated"]);
    assert.deepEqual(got.found, { name: one.name, folder: one.folder, held: false });
    assert.deepEqual([got.record.id, got.record, got.name, got.gated], [one.id, got.read.record, "Talk 1", false]);
    for (const other of ["Talk 1", got.record.label, one.name, one.folder, one.id.slice(-6), one.id.slice(0, -1), "e-20261014", one.id.toUpperCase(), ` ${one.id}`, `${one.id}0`, "", undefined, null, 5, [one.id], { toString: () => one.id }])
      assert.deepEqual(videoOf(t.ctx, other), GONE, String(other));
    t.done();
  });

  it("names and gates each video as the library's row does, whatever its stage", async () => {
    const t = setup();
    const { ids } = manyVideos(t, 10);
    // And one that is a version of a session, and a session whose mark is cleared: rows of a private video too.
    episodeAs(t, { id: "e-20261021-c4c4c4", name: `2026-10-21 Coaching (${MAC})`, record: { ...SESSION, versionOf: idOf(2) } });
    episodeAs(t, { id: "e-20261021-c5c5c5", name: `2026-10-21 Cleared (${MAC})`, record: { ...SESSION, kind: "finished", session: CLEARED } });
    const rows = await rowsOf(t);
    const seen = {};
    for (const id of [...ids, "e-20261021-c4c4c4", "e-20261021-c5c5c5"]) {
      const got = videoOf(t.ctx, id);
      seen[id] = [got.name, got.gated];
      // A footage part is in its plan's row and has none of its own: it is named by its label, and gated.
      assert.deepEqual(seen[id], rows[id] ? [rows[id].name, rows[id].gated] : [got.record.label, true], id);
      assert.equal(got.name.includes(MARKER), false, id);
    }
    assert.deepEqual([videoOf(t.ctx, idOf(2)).found.held, seen[idOf(2)][1], seen[idOf(2)][0] === "Talk 3"], [true, true, false], "held beside the session, and not named");
    assert.deepEqual([seen[idOf(1)], seen[idOf(6)]], [["Talk 2", false], ["Talk 7", false]], "a video of her own, and a plan");
    assert.equal(Object.keys(rows).length, 11, "every video but the part has a row");
    t.done();
  });

  it("does not read a video Dropbox has not brought down, and gates every other that it may be a version of", async () => {
    const t = setup();
    const one = video(t, 1);
    const coming = video(t, 2, { ...SESSION, versionOf: one.id });
    const file = recordFile(coming.folder, 1);
    const ctx = notWhole(t, file);
    const { result, calls } = await watched(() => [videoOf(ctx, coming.id), videoOf(ctx, one.id)], { names: ["readFileSync", "openSync"] });
    assert.deepEqual(calls.filter(({ path }) => path === file), [], "nothing of it is read, which would bring it down");
    assert.deepEqual(result[0], GONE);
    // It may be a version of what is coming, a session, and cannot be told: named by its label and gated, as the library's row.
    assert.deepEqual([result[1].found.held, result[1].name, result[1].gated], [false, one.record.label, true]);
    // Once it is here, the first is held by it.
    const now = videoOf(t.ctx, one.id);
    assert.deepEqual([now.found.held, now.name, now.gated], [true, one.record.label, true]);
    t.done();
  });

  it("writes nothing, on this Mac or in BRIMM Video, a session read after another kind included", () => {
    const t = setup();
    const { ids } = manyVideos(t, 10);
    // Answered a session after it was read as another kind: every other command that reads it notes it on this Mac (edit.js noteSessionsAfterAll).
    const after = video(t, 1, { ...SESSION, session: { ...MARK, emptyRevision: 2 } });
    const before = [snapshotOf(t.home), snapshotOf(t.root)];
    for (const id of [...ids, after.id, "e-20261014-000000"]) {
      const got = videoOf(t.ctx, id);
      mayUse(t.ctx, got);
      mayUse(t.ctx, got, { gated: true });
    }
    assert.deepEqual([snapshotOf(t.home), snapshotOf(t.root)], before);
    // The way every other command reads it writes that note: the snapshots above would have seen one.
    episodeAt(t.ctx, after.name);
    assert.notDeepEqual(snapshotOf(t.home), before[0]);
    t.done();
  });

  it("reads afresh each time it is asked: a video answered a session meanwhile, or a version of one, is gated and named by its label", () => {
    const t = setup();
    const [one, two] = [video(t, 1), video(t, 2)];
    assert.deepEqual([one, two].map(({ id }) => [videoOf(t.ctx, id).name, videoOf(t.ctx, id).gated]), [["Talk 1", false], ["Talk 2", false]]);
    changed(one, SESSION);
    video(t, 3, { ...SESSION, versionOf: two.id });
    assert.deepEqual([one, two].map(({ id, record }) => [videoOf(t.ctx, id).name === record.label, videoOf(t.ctx, id).gated]), [[true, true], [true, true]]);
    t.done();
  });

  it("neither names a video whose newest record cannot be believed nor says it is not private, as an older record may", () => {
    const t = setup();
    const title = { name: { text: `${MARKER}'s launch`, placeholder: false } };
    const cut = video(t, 1, title);
    cutInHalf(cut, 2, { ...cut.record, ...SESSION });
    const copied = video(t, 2, title);
    writeFileSync(join(copied.folder, "record", `0001 (${LAPTOP}'s conflicted copy 2026-10-15).json`), recordText(copied.record));
    const newer = video(t, 3, title);
    writeFileSync(recordFile(newer.folder, 2), JSON.stringify({ ...newer.record, rev: 2, version: 99 }));
    for (const [why, { id, folder }] of Object.entries({ "its newest is cut in half": cut, "it is in two copies": copied, "a newer Studio wrote it": newer })) {
      const got = videoOf(t.ctx, id);
      assert.deepEqual([got.found.folder, got.record.id, got.name, got.gated], [folder, id, "", true], why);
      assert.deepEqual(mayUse(t.ctx, got, { gated: true }), NOT_NOW, why);
    }
    t.done();
  });

  it("believes no video whose newest record Dropbox has taken away, though the one before it reads whole and says nothing of a session", () => {
    const t = setup();
    const title = `Talk with ${MARKER}`;
    const one = video(t, 1, { name: { text: title, placeholder: false } });
    // Looked at while it was a video of her own, before anything was written here.
    const before = videoOf(t.ctx, one.id);
    assert.deepEqual([before.name, before.gated, mayUse(t.ctx, before)], [title, false, null]);
    // Answered a client session here, as `kind` writes it, and then Dropbox takes that record away (a restore, a rewind, a deletion elsewhere).
    changedHere(t, one, SESSION);
    rmSync(recordFile(one.folder, 2));
    const got = videoOf(t.ctx, one.id);
    assert.deepEqual([got.found.folder, got.record.rev, got.name, got.gated], [one.folder, 1, "", true], "neither named by its old title nor said not to be private");
    // Refused for every caller, and one looked at before the answer was written too.
    for (const video of [got, before]) assert.deepEqual([mayUse(t.ctx, video), mayUse(t.ctx, video, { gated: true })], [NOT_NOW, NOT_NOW]);
    // A command that writes says so once and takes the record as it is (episode.js acceptRev): then it may be used again.
    acceptRev(t.home, one.id, 1);
    const again = videoOf(t.ctx, one.id);
    assert.deepEqual([again.name, again.gated, mayUse(t.ctx, again)], [title, false, null]);
    t.done();
  });

  it("finds none when two folders hold its id, since it cannot tell which one she chose", () => {
    const t = setup();
    const one = video(t, 1);
    episodeAs(t, { id: one.id, name: `${one.name} (${LAPTOP}'s conflicted copy 2026-10-15)`, record: { ...one.record, name: { text: "Talk 1 again", placeholder: false } } });
    assert.deepEqual(videoOf(t.ctx, one.id), GONE);
    t.done();
  });

  it("finds none when BRIMM Video, or its Episodes, is not there", () => {
    const t = setup();
    const one = video(t, 1);
    rmSync(join(t.root, "Episodes"), { recursive: true });
    assert.deepEqual(videoOf(t.ctx, one.id), GONE);
    rmSync(t.root, { recursive: true });
    assert.deepEqual(videoOf(t.ctx, one.id), GONE);
    assert.equal(existsSync(t.root), false, "nothing makes it again");
    t.done();
  });
});

describe("mayUse: when the video may be used", () => {
  // A key laid over as undefined is not in the record: episodeAs writes it as JSON.
  const PLAN = { kind: null, video: null, reading: undefined, answer: { state: "planned", by: "plan new", on: MAC, at: AT, private: "no" },
    planned: { route: "script", title: "Talk 1", voice: null, at: AT, on: MAC, set: AT, cues: [], shots: [{ n: 1, kind: "talking", what: "Open to the camera." }], lines: ["One."], filmed: null } };
  const PART = { kind: null, reading: undefined, answer: { state: "part", guess: null, seen: "wide, 1:00", came: "camera", match: null, by: "footage", on: MAC, at: AT, private: "no" }, partOf: { id: "e-20261014-c10009", as: "talking", shot: null, client: false } };
  const UNANSWERED = { kind: null, reading: undefined, answer: { state: "needs your answer", guess: "raw", seen: "wide, 2:00", came: "camera", match: null } };
  const LEFT = { kind: null, reading: undefined, answer: { state: "not for brimm-video", guess: null, seen: "", came: null, match: null } };
  /** The first video of a world of its own, with `record` over it and then `more` done to it, and what mayUse says of it: `both`, for a caller that
      does not ask for private videos and for one that does. */
  function asked(record, more = () => {}) {
    const t = setup();
    const one = video(t, 1, record);
    more(t, one);
    const got = videoOf(t.ctx, one.id);
    return { t, one, got, both: [mayUse(t.ctx, got), mayUse(t.ctx, got, { gated: true })] };
  }
  const REFUSED = [NOT_NOW, NOT_NOW];
  const ONLY_GATED = [NOT_NOW, null];

  it("lets a video of her own through, kept on this Mac, whatever its kind, archived or not", () => {
    for (const [why, record] of Object.entries({
      raw: {}, finished: { kind: "finished" }, "short video": { kind: "short video" }, archived: { archived: ARCHIVED }
    })) {
      const { t, got, both } = asked(record);
      assert.deepEqual([got.gated, both], [false, [null, null]], why);
      t.done();
    }
  });

  it("refuses one that is not there, however it is given", () => {
    const t = setup();
    for (const none of [GONE, videoOf(t.ctx, ID), {}, null, undefined]) assert.deepEqual([mayUse(t.ctx, none), mayUse(t.ctx, none, { gated: true })], REFUSED, JSON.stringify(none));
    t.done();
  });

  it("refuses one with no record that reads", () => {
    const t = setup();
    const one = video(t, 1);
    const { found } = videoOf(t.ctx, one.id);
    writeFileSync(recordFile(one.folder, 1), "{");
    const read = readEpisode(one.folder);
    assert.deepEqual([read.code, videoOf(t.ctx, one.id)], ["NONE", GONE]);
    assert.deepEqual([mayUse(t.ctx, { found, read, record: undefined, name: "", gated: false }), mayUse(t.ctx, { found, read, record: undefined, name: "", gated: false }, { gated: true })], REFUSED);
    t.done();
  });

  it("refuses one in two copies of its record", () => {
    const { t, got, both } = asked({}, (_, one) => writeFileSync(join(one.folder, "record", `0001 (${LAPTOP}'s conflicted copy 2026-10-15).json`), recordText(one.record)));
    assert.deepEqual([got.read.code, both], ["CONFLICTED", REFUSED]);
    t.done();
  });

  it("refuses one a newer Studio wrote", () => {
    const { t, got, both } = asked({}, (_, one) => writeFileSync(recordFile(one.folder, 2), JSON.stringify({ ...one.record, rev: 2, version: 99 })));
    assert.deepEqual([got.read.newer, both], [true, REFUSED]);
    t.done();
  });

  it("refuses one whose newest record is cut in half, though the one before it reads whole: 0007 archived, 0008 not", () => {
    const { t, got, both } = asked({ archived: ARCHIVED }, (_, one) => {
      writeFileSync(recordFile(one.folder, 7), recordText({ ...one.record, rev: 7 }));
      cutInHalf(one, 8, { ...one.record, archived: null });
    });
    // readEpisode gives the older record without a word: nothing it says, that it is archived least of all, can be believed.
    assert.deepEqual([got.read.record.rev, got.read.record.archived, got.read.why], [7, ARCHIVED, undefined]);
    assert.deepEqual(both, REFUSED);
    t.done();
  });

  it("refuses one whose record is written again, or is gone, since it was looked at", () => {
    const t = setup();
    const one = video(t, 1);
    const got = videoOf(t.ctx, one.id);
    assert.equal(mayUse(t.ctx, got), null);
    changed(one, { name: { text: "Talk one", placeholder: false } });
    assert.deepEqual(mayUse(t.ctx, got), NOT_NOW);
    const again = videoOf(t.ctx, one.id);
    assert.deepEqual([again.name, mayUse(t.ctx, again)], ["Talk one", null], "looked at again, it may be used");
    // A folder with no record to list has none numbered above the one read: that is not the same as holding it.
    rmSync(one.folder, { recursive: true });
    assert.deepEqual([mayUse(t.ctx, again), mayUse(t.ctx, again, { gated: true })], REFUSED);
    t.done();
  });

  it("refuses one on another Mac", () => {
    const { t, both } = asked({ local: { on: LAPTOP } });
    assert.deepEqual(both, REFUSED);
    t.done();
  });

  it("refuses one kept on no Mac, whose files are all in BRIMM Video, or on one its record does not name", () => {
    const { t, got, both } = asked({ local: undefined });
    assert.deepEqual([Object.hasOwn(got.record, "local"), got.gated, both], [false, false, REFUSED]);
    // No record that reads names no Mac (episode.js), and where.js onOtherMac says "" of one: here that is no yes.
    const unnamed = { ...got, record: { ...got.record, local: {} } };
    assert.deepEqual([mayUse(t.ctx, unnamed), mayUse(t.ctx, unnamed, { gated: true })], REFUSED);
    t.done();
  });

  it("refuses a plan", () => {
    const { t, got, both } = asked(PLAN);
    assert.deepEqual([got.name, got.gated, both], ["Talk 1", false, REFUSED]);
    t.done();
  });

  it("refuses a footage part", () => {
    const { t, got, both } = asked(PART);
    assert.deepEqual([got.gated, both], [true, REFUSED]);
    t.done();
  });

  it("refuses a private video, and lets one through for the caller that asks for them: archived or not, a session, one left alone, one not answered", () => {
    for (const [why, record] of Object.entries({
      "a session": SESSION, "an archived session": { ...SESSION, archived: ARCHIVED }, "a session whose mark is cleared": { ...SESSION, kind: "finished", session: CLEARED },
      "one left alone": LEFT, "one left alone and archived": { ...LEFT, archived: ARCHIVED }, "one not answered": UNANSWERED, "one not answered, archived": { ...UNANSWERED, archived: ARCHIVED }
    })) {
      const { t, got, both } = asked(record);
      assert.deepEqual([got.gated, both], [true, ONLY_GATED], why);
      t.done();
    }
  });

  it("refuses a version of a session the same way", () => {
    const { t, got, both } = asked({}, (w, one) => video(w, 2, { ...SESSION, versionOf: one.id }));
    assert.deepEqual([got.found.held, both], [true, ONLY_GATED]);
    t.done();
  });

  it("refuses one that may be a version of what Dropbox has not brought down, a session, for the caller that asks for private ones too", () => {
    const t = setup();
    const one = video(t, 1, { archived: ARCHIVED });
    const before = videoOf(t.ctx, one.id);
    assert.equal(mayUse(t.ctx, before), null);
    const ctx = notWhole(t, recordFile(video(t, 2, { ...SESSION, versionOf: one.id }).folder, 1));
    const got = videoOf(ctx, one.id);
    assert.deepEqual([got.found.held, got.gated], [false, true]);
    assert.deepEqual([mayUse(ctx, got), mayUse(ctx, got, { gated: true })], REFUSED);
    // It is asked again each time: one looked at before that folder began to arrive is refused too.
    assert.deepEqual([before.gated, mayUse(ctx, before), mayUse(ctx, before, { gated: true })], [false, ...REFUSED]);
    t.done();
  });

  it("refuses, unless private ones are asked for, a video that does not say whether it is private", () => {
    const t = setup();
    const { gated, ...got } = videoOf(t.ctx, video(t, 1).id);
    assert.equal(gated, false);
    assert.deepEqual(mayUse(t.ctx, got), NOT_NOW);
    t.done();
  });
});

describe("a version of a client session whose other record cannot be believed", () => {
  /** The first video of a world is a raw video of her own, and the second a new version of it, also her own. `state` is then done to the first:
      a session, told of by a record that cannot be believed. */
  function beside(state) {
    const t = setup();
    const first = video(t, 1);
    const later = video(t, 2, { versionOf: first.id, name: { text: `Talk with ${MARKER}`, placeholder: false } });
    // Looked at before anything was said of a session: its own title, and it may be used.
    const before = videoOf(t.ctx, later.id);
    assert.deepEqual([before.name, before.gated, mayUse(t.ctx, before)], [`Talk with ${MARKER}`, false, null]);
    state(t, first);
    return { t, first, later, before };
  }
  const sessionNow = (t, one) => changedHere(t, one, SESSION);
  const held = (one) => [one.record.label, true];
  const halfOf = (text) => text.slice(0, Math.floor(text.length / 2));
  const copyOf = (one, text) => writeFileSync(join(one.folder, "record", `0001 (${LAPTOP}'s conflicted copy 2026-10-15).json`), text);

  // Each of these could be told before: the session is read, and the version is held by it.
  for (const [why, state] of Object.entries({
    "its record reads whole": sessionNow,
    "a newer Studio wrote it": (t, one) => writeFileSync(recordFile(one.folder, 2), JSON.stringify({ ...one.record, ...SESSION, rev: 2, version: 99 })),
    "a conflicted copy of its record says it": (t, one) => copyOf(one, recordText({ ...one.record, ...SESSION }))
  })) {
    it(`is held by the session, for a caller that does not ask for private videos alone, when ${why}`, () => {
      const { t, later } = beside(state);
      const got = videoOf(t.ctx, later.id);
      assert.deepEqual([got.found.held, got.name, got.gated], [true, ...held(later)]);
      assert.deepEqual([mayUse(t.ctx, got), mayUse(t.ctx, got, { gated: true })], [NOT_NOW, null]);
      t.done();
    });
  }

  // And each of these cannot: nothing that reads says a session, so it may be one. It is refused for every caller, as one still arriving is.
  for (const [why, state, more = {}] of [
    ["its newest record is cut in half", (t, one) => { sessionNow(t, one); writeFileSync(recordFile(one.folder, 2), halfOf(readFileSync(recordFile(one.folder, 2), "utf8"))); }],
    ["its newest record is empty", (t, one) => { sessionNow(t, one); writeFileSync(recordFile(one.folder, 2), ""); }],
    ["its newest record cannot be opened", (t, one) => { sessionNow(t, one); chmodSync(recordFile(one.folder, 2), 0o000); }, { skip: process.getuid?.() === 0 && "root reads a file that is shut" }],
    ["its only record does not read", (t, one) => writeFileSync(recordFile(one.folder, 1), halfOf(recordText({ ...one.record, ...SESSION })))],
    ["a conflicted copy of its record, which says a session, is cut in half", (t, one) => copyOf(one, halfOf(recordText({ ...one.record, ...SESSION })))],
    ["its folder is not in Episodes", (t, one) => { sessionNow(t, one); rmSync(one.folder, { recursive: true }); }],
    ["Dropbox took away the record that says it", (t, one) => { sessionNow(t, one); rmSync(recordFile(one.folder, 2)); }]
  ]) {
    it(`is named by its label, gated, and not to be used when ${why}`, more, () => {
      const { t, later, before } = beside(state);
      const got = videoOf(t.ctx, later.id);
      assert.deepEqual([got.name, got.gated], held(later));
      assert.deepEqual([mayUse(t.ctx, got), mayUse(t.ctx, got, { gated: true })], [NOT_NOW, NOT_NOW]);
      // Asked again of one looked at before: it is refused too.
      assert.deepEqual([mayUse(t.ctx, before), mayUse(t.ctx, before, { gated: true })], [NOT_NOW, NOT_NOW]);
      t.done();
    });
  }

  for (const [why, state] of Object.entries({
    "the only record of a later version does not read": (t, one) => {
      const later = video(t, 3, { ...SESSION, versionOf: one.id });
      writeFileSync(recordFile(later.folder, 1), halfOf(recordText(later.record)));
    },
    "Dropbox took away the record that says a later version is a session": (t, one) => {
      const later = video(t, 3, { versionOf: one.id });
      changedHere(t, later, SESSION);
      rmSync(recordFile(later.folder, 2));
    }
  })) {
    it(`holds the earlier version the same way when ${why}`, () => {
      const t = setup();
      const one = video(t, 1, { name: { text: `Talk with ${MARKER}`, placeholder: false } });
      state(t, one);
      const got = videoOf(t.ctx, one.id);
      assert.deepEqual([got.name, got.gated], held(one));
      assert.deepEqual([mayUse(t.ctx, got), mayUse(t.ctx, got, { gated: true })], [NOT_NOW, NOT_NOW]);
      t.done();
    });
  }

  it("holds every answered video, not a private one, while any folder of Episodes holds a record that cannot be believed", () => {
    const t = setup();
    const own = video(t, 1);
    const session = video(t, 2, SESSION);
    const other = video(t, 3);
    writeFileSync(recordFile(other.folder, 2), "{");
    // A folder with no link to either: it may be the version that links them, so nothing here can be told of the first.
    const got = videoOf(t.ctx, own.id);
    assert.deepEqual([got.name, got.gated, mayUse(t.ctx, got), mayUse(t.ctx, got, { gated: true })], [own.record.label, true, NOT_NOW, NOT_NOW]);
    // A session is private already, and named by its label: a caller that asks for private videos is not held up.
    const private_ = videoOf(t.ctx, session.id);
    assert.deepEqual([private_.gated, mayUse(t.ctx, private_), mayUse(t.ctx, private_, { gated: true })], [true, NOT_NOW, null]);
    // Put right, it may be used again.
    rmSync(recordFile(other.folder, 2));
    const after = videoOf(t.ctx, own.id);
    assert.deepEqual([after.name, after.gated, mayUse(t.ctx, after)], ["Talk 1", false, null]);
    t.done();
  });
});

describe("pendingState: whether a check of the video is still owed", () => {
  const KIND = "original";
  const folderOf = (t, kind = KIND) => join(pendingFolder(t.home), kind);
  const put = (t, name, text = "{}", kind = KIND) => {
    mkdirSync(folderOf(t, kind), { recursive: true });
    writeFileSync(join(folderOf(t, kind), name), text);
  };

  it("is none for a folder that is not there, an empty one, and one that holds other videos' alone", () => {
    const t = setup();
    assert.equal(pendingState(t.home, KIND, ID), "none");
    mkdirSync(folderOf(t), { recursive: true });
    assert.equal(pendingState(t.home, KIND, ID), "none");
    put(t, "e-20261014-3fa9c2.json");
    put(t, `${ID}0.json`);
    put(t, `x${ID}.json`);
    assert.equal(pendingState(t.home, KIND, ID), "none");
    // Of another kind, it is that kind's.
    put(t, `${ID}.json`, "{}", "poster");
    assert.deepEqual([KIND, "poster"].map((kind) => pendingState(t.home, kind, ID)), ["none", "there"]);
    t.done();
  });

  it("is there for what Studio itself keeps of a check, of every kind it has, until it takes it away", () => {
    const t = setup();
    assert.ok(PENDING_KINDS.includes("original") && PENDING_KINDS.includes("final"));
    for (const kind of PENDING_KINDS) {
      const pending = { version: 1, kind, id: ID, revision: 3, rev: 4, entries: [], lastCopy: 1 };
      writePending(t.home, pending);
      assert.deepEqual([ID, "e-20261014-3fa9c2"].map((id) => pendingState(t.home, kind, id)), ["there", "none"], kind);
      removePending(t.home, pending);
      assert.equal(pendingState(t.home, kind, ID), "none", kind);
    }
    t.done();
  });

  it("is there for one of its own, whatever it holds: whole, garbled, empty, half written, a hand-off's", async () => {
    for (const [name, text, kind] of [
      [`${ID}.json`, JSON.stringify({ kind: "original", id: ID, stage: "release" })], [`${ID}.json`, `{"id":"${ID}`], [`${ID}.json`, ""], [`${ID}.json.writing`, "{"], [`${ID}-3.json`, "{}", "final"]
    ]) {
      const t = setup();
      put(t, name, text, kind);
      const { result, calls } = await watched(() => pendingState(t.home, kind || KIND, ID), { names: ["readFileSync", "openSync"] });
      assert.deepEqual([result, calls.filter(({ path }) => path.startsWith(t.home))], ["there", []], `${name}, and nothing is opened`);
      t.done();
    }
  });

  it("cannot be told of a folder that will not list, of a kind of check Studio has not, or of no video", { skip: process.getuid?.() === 0 && "root reads a folder that is shut" }, () => {
    const t = setup();
    put(t, "e-20261014-3fa9c2.json");
    chmodSync(folderOf(t), 0o000);
    try {
      assert.equal(pendingState(t.home, KIND, ID), "cant-tell");
    } finally {
      chmodSync(folderOf(t), 0o755);
    }
    writeFileSync(join(pendingFolder(t.home), "final"), "a file where the folder should be");
    assert.equal(pendingState(t.home, "final", ID), "cant-tell");
    for (const id of ["", undefined, null, 5]) assert.equal(pendingState(t.home, KIND, id), "cant-tell", String(id));
    // Its folder is not there, which would be "none" of a kind Studio has.
    for (const kind of ["originals", "", undefined]) assert.equal(pendingState(t.home, kind, ID), "cant-tell", String(kind));
    for (const home of ["", undefined]) assert.equal(pendingState(home, KIND, ID), "cant-tell", String(home));
    t.done();
  });
});

describe("what the scripts say", () => {
  /** Each line by its place in FILES_WORDS, as the approval list writes it, its markers in place. */
  const N = "<name>";
  const LINES = {
    "down.bringing": (say) => [say("<part>")],
    "down.done": (say) => [say(N)],
    "down.here": (say) => [say(N)],
    "down.room": (say) => [say(N)],
    "down.failed": (say) => [say(N)],
    "down.stopped": (say) => [say(N)],
    "online.done": (say) => [say(N)],
    "online.cloud": (say) => [say(N)],
    "online.not-uploaded": (say) => [say(N)],
    "online.not-done": (say) => [say(N)],
    "online.failed": (say) => [say(N)],
    "copy.copying": (say) => [say(N, "<part>")],
    "copy.done": (say) => [say(N)],
    "copy.fileName": (say) => [say(N, { original: true, ending: ".<ending>" }), say(N, { ending: ".<ending>" }), ...[true, false].map((original) => say(N, { original, ending: ".<ending>", n: 2 }).replace(" 2.", " <n>."))],
    "copy.dropbox": (say) => [say],
    "copy.cant-tell": (say) => [say],
    "copy.studio": (say) => [say],
    "copy.room": (say) => [say(N)],
    "copy.drop": (say) => [say],
    "copy.failed": (say) => [say(N)],
    "copy.stopped": (say) => [say],
    "trash.title": (say) => [say(N)],
    "trash.button": (say) => [say],
    "trash.these": (say) => [say],
    "trash.copy": (say) => [say("<size>")],
    "trash.recording": (say) => [say("<size>")],
    "trash.recording-gone": (say) => [say("<size>")],
    "trash.rough": (say) => [say("<size>")],
    "trash.words": (say) => [say("<size>")],
    "trash.stays": (say) => [say],
    "trash.stays-final": (say) => [say],
    "trash.stays-handoff": (say) => [say],
    "trash.stays-gone": (say) => [say],
    "trash.stays-final-gone": (say) => [say],
    "trash.stays-handoff-gone": (say) => [say],
    "trash.projects": (say) => [say],
    "trash.reel-kit": (say) => [say],
    "trash.captions": (say) => [say],
    "trash.warning": (say) => [say],
    "trash.last-copy": (say) => [say],
    "trash.done": (say) => [say(N, "<size>")],
    "trash.nothing": (say) => [say(N)],
    "trash.only-copy": (say) => [say(N)],
    "trash.open": (say) => [say],
    "trash.cant-tell": (say) => [say],
    "trash.changed": (say) => [say(N)],
    "trash.refused": (say) => [say(N)],
    "trash.partial": (say) => [say(N)],
    "trash.folder": (say) => [say(N), say(N, 2).replace(/ 2$/, " <n>")],
    "dropdelete.title": (say) => [say(N)],
    "dropdelete.button": (say) => [say],
    "dropdelete.first": (say) => [say("<size>")],
    "dropdelete.gone": (say) => [say("<size>")],
    "dropdelete.here": (say) => [say],
    "dropdelete.none": (say) => [say],
    "dropdelete.cant-tell": (say) => [say],
    "dropdelete.history": (say) => [say],
    "dropdelete.rest": (say) => [say],
    "dropdelete.to-post": (say) => [say],
    "dropdelete.last": (say) => [say],
    "dropdelete.deleted": (say) => [say(N)],
    "dropdelete.uploading": (say) => [say(N)],
    "dropdelete.not-uploaded": (say) => [say(N)],
    "dropdelete.changed": (say) => [say(N)],
    "dropdelete.failed": (say) => [say(N)],
    "dropdelete.partial": (say) => [say(N)],
    "dropdelete.unfinished": (say) => [say],
    "dropdelete.nothing": (say) => [say(N)],
    "at-work": (say) => [say(N)],
    missing: (say) => [say(N)],
    "not-now": (say) => [say(N), say("")]
  };
  /** The places of a table of words, "down.done" and so on, and what is at each. */
  const placesOf = (table, at = "") => Object.entries(table).flatMap(([key, value]) => (value && typeof value === "object" ? placesOf(value, `${at}${key}.`) : [[`${at}${key}`, value]]));

  it("holds every line of the approval list's files section, word for word, and no other", () => {
    const places = placesOf(FILES_WORDS);
    assert.deepEqual(places.map(([place]) => place).sort(), Object.keys(LINES).sort());
    const said = places.flatMap(([place, value]) => LINES[place](value));
    assert.deepEqual([...said].sort(), [...APPROVAL.files].sort());
  });

  it("says this video when it has no name to give, and names a copy with its own ending, or none", () => {
    for (const none of ["", undefined]) assert.equal(FILES_WORDS["not-now"](none), "That can't be done with this video now. Look again at the list.");
    assert.deepEqual([FILES_WORDS.copy.fileName("Talk 1", { ending: ".MOV" }), FILES_WORDS.copy.fileName("Talk 1", { original: true, n: 1, ending: ".mov" }), FILES_WORDS.copy.fileName("Talk 1", { n: 99 })], ["Talk 1.MOV", "Talk 1, original.mov", "Talk 1 99"]);
  });

  it("is frozen: no script changes a line", () => {
    for (const table of [FILES_WORDS, FILES_WORDS.down, FILES_WORDS.online, FILES_WORDS.copy, FILES_WORDS.trash, FILES_WORDS.dropdelete]) assert.ok(Object.isFrozen(table));
  });
});

describe("what edit.js gives the scripts", () => {
  it("answers a script from its own context and what videoOf gives: whether a run is at work on the video, and whether the library is unsure of it", async () => {
    const OF_IT = { ...SESSION, versionOf: "e-20261014-c10001" };
    for (const [why, begin, code] of [
      ["nothing is at work", () => {}, "false,false"],
      ["a run holds its lock", (t, { name }) => void takeEpisodeLock(lockOf(t.home, name), "read", () => true), "true,false"],
      ["its copy for HyperFrames is being made", (t, { name }) => void takeEpisodeLock(workCopyLockOf(t.home, name), "workcopy", () => true), "true,false"],
      ["a Reel Kit edit of it is queued", (t, { id }) => enqueue(t.home, { id: "q1", episode: id, key: "main", version: null, mode: "lofi", job: "edit", at: "now", pid: 4242 }, () => true), "true,false"],
      ["Dropbox has not brought another video down", (t) => {
        const file = recordFile(video(t, 2, OF_IT).folder, 1);
        return { isWhole: (path) => path !== file };
      }, "false,true"]
    ]) {
      const t = setup();
      const one = video(t, 1);
      mkdirSync(episodeWork(t.home, one.name), { recursive: true });
      const deps = begin(t, one) || {};
      const go = async ({ ctx, request }) => {
        const { found, record } = videoOf(ctx, request.id);
        return { ok: true, code: String([atWorkOn(ctx, found, record), unsureNow(ctx, found, record)]), words: "" };
      };
      const r = await appOn(t, { go }, ["go"], { line: JSON.stringify({ id: one.id }), deps: { alive: () => true, ...deps } });
      assert.deepEqual([r.code, r.last?.code], [0, code], why);
      t.done();
    }
  });

  it("gives them the lock an answer holds, one at a time, and episodeAt by the name its tests knew too", () => {
    const t = setup();
    const { found } = videoOf(t.ctx, video(t, 1).id);
    const lock = takeAnswerLock(t.ctx, found.name, "trash");
    assert.equal(lock.file, join(episodeWork(t.home, found.name), "answer.lock"));
    assert.equal(takeAnswerLock(t.ctx, found.name, "trash"), null);
    assert.equal(episodeAt, episodeAtForTest);
    t.done();
  });
});
