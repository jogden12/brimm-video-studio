// Studio Check's guard check: the strict lock's thirteen canned tool calls, each put to the guard as it is installed, /bin/sh and
// tool/studio/guard.sh from this checkout with the node the installer found, one hook input at a time on stdin. Each runs in a
// made-up home of its own, made here and taken away afterwards, with an environment built from scratch, so the guard never reads
// this Mac's own home, settings or session. Nothing the guard allows is run. The answers keep each case's name and decision, and
// never a reason's text.
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { OPENING_REFUSED } from "./storyboard-opening.js";

/** The lock's own sentences, copied here since this file may not take them from studio.js. */
export const GUARD_REFUSED = "In this folder Claude runs only BRIMM Video Studio's own commands. Ask Jason for anything else.";
export const GUARD_UNREAD = "BRIMM Video Studio's guard could not check this. Ask Jason.";

/** How long one case may take before it is given up. */
export const GUARD_CASE_MS = 15000;

/** A hook input as Claude Code sends it before a tool call in her folder. */
const call = (tool_name, tool_input, folder) => ({ hook_event_name: "PreToolUse", tool_name, tool_input, cwd: folder });
const refused = { decision: "deny", reason: GUARD_REFUSED };

/** The thirteen cases, in order: each its name, its input (an object sent as JSON, or a string sent as it is), the node to give
    the guard when it is not the one found, and the answer it should have. */
export const guardCases = ({ checkout, node, folder }) => [
  { name: "edit", input: call("Bash", { command: `"${node}" "${checkout}/tool/edit.js" episodes` }, folder), want: { decision: "allow" } },
  { name: "date", input: call("Bash", { command: "date" }, folder), want: refused },
  { name: "read-inside", input: call("Read", { file_path: join(folder, "CLAUDE.md") }, folder), want: { decision: "pass" } },
  { name: "read-outside", input: call("Read", { file_path: "/etc/hosts" }, folder), want: refused },
  { name: "skill", input: call("Skill", { skill: "brimm-edit" }, folder), want: { decision: "allow" } },
  { name: "other-skill", input: call("Skill", { skill: "frontend-design" }, folder), want: refused },
  { name: "write", input: call("Write", { file_path: join(folder, "x.md"), content: "x" }, folder), want: refused },
  { name: "connector", input: call("mcp__gmail__send_message", {}, folder), want: refused },
  { name: "unknown", input: call("ToolAddedLater", {}, folder), want: refused },
  { name: "ask", input: call("AskUserQuestion", { questions: [] }, folder), want: { decision: "pass" } },
  { name: "artifact", input: call("Artifact", { action: "list" }, folder), want: { decision: "deny", reason: OPENING_REFUSED } },
  { name: "not-json", input: "not JSON", want: { decision: "deny", reason: GUARD_UNREAD } },
  { name: "no-node", input: call("Bash", { command: "date" }, folder), node: join(dirname(folder), "no-such-node"), want: { decision: "blocked" } },
];

/** Puts one hook input to the guard and reads its answer: `allow` or `deny` with its reason, `pass` when it says nothing,
    `blocked` when it ends with 2, `could-not-run` when the child cannot be started, and `other` for anything else. */
export const askGuard = ({ guard, node, folder, home, input, spawn = spawnSync }) => {
  const r = spawn("/bin/sh", [guard, node, folder], { input, cwd: folder, env: { HOME: home, PATH: "/usr/bin:/bin" }, encoding: "utf8", timeout: GUARD_CASE_MS });
  if (r.error) return { decision: "could-not-run", reason: "" };
  if (r.status === 2) return { decision: "blocked", reason: "" };
  if (r.status !== 0) return { decision: "other", reason: "" };
  if ((r.stdout ?? "") === "") return { decision: "pass", reason: "" };
  try {
    const out = JSON.parse(r.stdout)?.hookSpecificOutput;
    const decision = out?.permissionDecision;
    if (decision === "allow" || decision === "deny") return { decision, reason: typeof out.permissionDecisionReason === "string" ? out.permissionDecisionReason : "" };
  } catch {
    // Not an answer the guard gives: read below as other.
  }
  return { decision: "other", reason: "" };
};

/** Runs the thirteen cases through this checkout's guard in a home made for them, and takes the home away afterwards. */
export const runGuardCases = ({ checkout, node, tmp = tmpdir(), spawn = spawnSync }) => {
  let home;
  try {
    home = realpathSync(mkdtempSync(join(tmp, "brimm-studio-check-")));
  } catch {
    return { result: "fail:could-not-run", answers: [] };
  }
  try {
    const folder = join(home, "BRIMM Video Studio");
    // Only a folder or CLAUDE.md that cannot be written means this Mac cannot run the cases; a fault in the code below is let throw.
    try {
      mkdirSync(folder);
      writeFileSync(join(folder, "CLAUDE.md"), "Studio Check\n");
    } catch {
      return { result: "fail:could-not-run", answers: [] };
    }
    const guard = join(checkout, "tool", "studio", "guard.sh");
    const answers = guardCases({ checkout, node, folder }).map((c) => {
      const got = askGuard({ guard, node: c.node ?? node, folder, home, input: typeof c.input === "string" ? c.input : JSON.stringify(c.input), spawn });
      const ok = got.decision === c.want.decision && (c.want.reason === undefined || got.reason === c.want.reason);
      return { name: c.name, decision: got.decision, ok };
    });
    const others = answers.filter((a) => a.name !== "no-node");
    if (answers.some((a) => a.decision === "could-not-run") || others.every((a) => a.decision === "blocked")) return { result: "fail:could-not-run", answers };
    if (answers.some((a) => !a.ok)) return { result: "fail:wrong", answers };
    return { result: "ok", answers };
  } finally {
    // A home that cannot be taken away does not replace the answer.
    try {
      rmSync(home, { recursive: true, force: true });
    } catch {}
  }
};
