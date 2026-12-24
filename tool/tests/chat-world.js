// A made-up home with a stand-in for Claude Code in it (stand-ins/claude-chat.mjs), and her chat's run started on it as chat-host.js
// starts one (chat-claude.js startClaude). No Claude Code of this Mac is run, and nothing outside the made-up home is written.
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { spawn as realSpawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { startClaude } from "../chat-claude.js";
import { chatArgs, chatEnv, chatSettings, writeSkill } from "../chat-lock.js";

const HERE = dirname(fileURLToPath(import.meta.url));
export const CHECKOUT = resolve(HERE, "..", "..");
const STAND_IN = join(HERE, "stand-ins", "claude-chat.mjs");
/** Time limits short enough for a test, and long enough for a slow Mac to start the stand-in. */
export const SHORT = { ready: 20000, quiet: 60000, stop: 3000, endInterrupt: 500, endInt: 500, endTerm: 500, endKill: 5000 };

/** Wait, by the clock, until `look` answers with something. */
export async function until(look, what = "it", ms = 20000) {
  const deadline = Date.now() + ms;
  for (;;) {
    const found = look();
    if (found) return found;
    if (Date.now() > deadline) throw new Error(`waited ${ms} ms for ${what}`);
    await new Promise((done) => setTimeout(done, 10));
  }
}

/** Whether the process `pid` is there. */
export function running(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === "EPERM";
  }
}

/** Put the stand-in claude, playing `plan`, at `home`/.local/bin/claude, and give how to read what it was told. */
export function standIn(home, plan = {}) {
  const bin = join(home, ".local", "bin");
  mkdirSync(bin, { recursive: true });
  const planFile = join(bin, "plan.json");
  writeFileSync(planFile, JSON.stringify(plan));
  const claude = join(bin, "claude");
  writeFileSync(claude, `#!/bin/sh\nexec '${process.execPath}' '${STAND_IN}' '${planFile}' "$@"\n`);
  chmodSync(claude, 0o755);
  const logFile = join(bin, "log.jsonl");
  const entries = () => (existsSync(logFile) ? readFileSync(logFile, "utf8").split("\n").filter(Boolean).map((line) => JSON.parse(line)) : []);
  const log = () => {
    const all = entries();
    const starts = all.filter((entry) => entry.start).map((entry) => entry.start);
    return {
      lines: all.filter((entry) => entry.line).map((entry) => entry.line),
      signals: all.filter((entry) => entry.signal).map((entry) => entry.signal),
      starts,
      versions: all.filter((entry) => entry.version).length,
      auths: all.filter((entry) => entry.auth).length,
      ...starts.at(-1)
    };
  };
  const plans = (next) => writeFileSync(planFile, JSON.stringify(next));
  return { claude, log, plans };
}

/** A made-up home with her folder, the stand-in claude and a way to start a run on it. */
export function chatWorld({ plan = {} } = {}) {
  const home = realpathSync.native(mkdtempSync(join(tmpdir(), "brimm-chat-world-")));
  const folder = join(home, "BRIMM Video Studio");
  mkdirSync(folder);
  mkdirSync(join(home, "tmp"));
  const { claude, log, plans } = standIn(home, plan);
  const runs = [];
  let made = 0;

  const start = async ({ limits = {}, id = randomUUID(), resume = false } = {}) => {
    const skill = join(home, `skill-${++made}`);
    writeSkill(skill, { checkout: CHECKOUT, node: process.execPath, folder });
    const lock = chatSettings({ checkout: CHECKOUT, node: process.execPath, folder, skill });
    const events = [];
    /** Whether the run said it was answering as each event was said. */
    const answeringAt = [];
    let run = null;
    const signals = [];
    const spawn = (...given) => {
      const child = realSpawn(...given);
      const kill = child.kill.bind(child);
      child.kill = (signal) => {
        signals.push(signal);
        return kill(signal);
      };
      return child;
    };
    run = await startClaude({
      program: claude,
      args: chatArgs({ lock, skill, checkout: CHECKOUT, id, resume }),
      env: chatEnv({ home, tmp: join(home, "tmp"), base: { USER: "made-up", LOGNAME: "made-up" } }),
      cwd: folder,
      lock,
      expect: { id, folder, version: "2.1.354", skill },
      on: (event) => {
        events.push(event);
        answeringAt.push([event.event, run?.answering]);
      },
      limits: { ...SHORT, ...limits },
      spawn
    });
    Object.assign(run, { id, events, signals, answeringAt });
    runs.push(run);
    return run;
  };

  const alive = () => Boolean(log().pid) && running(log().pid);
  const done = async () => {
    for (const run of runs) await run.end();
    for (const { pid } of log().starts) if (running(pid)) process.kill(pid, "SIGKILL");
    rmSync(home, { recursive: true, force: true });
  };
  return { home, folder, checkout: CHECKOUT, claude, log, plans, start, alive, done };
}
