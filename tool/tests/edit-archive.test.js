// `archive` and `unarchive` (library window design 5.11, L4a): each writes the record's `archived` mark, or clears it, and changes nothing else.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { LATE_CHECK_MS } from "../dropbox.js";
import { HELP, editMain } from "../edit.js";
import { newPlannedEpisode, recordFile, recordText } from "../episode.js";
import { problemNotice } from "../finish-check.js";
import { ARCHIVED_WHY } from "../gate.js";
import { lockOf, resultFile, takeEpisodeLock } from "../detached.js";
import { workCopyLockOf } from "../workcopy.js";
import { episodeWork } from "../settings.js";
import { PIN } from "../hyperframes.js";
import { entryOf, projectFolderOf, writeState } from "../reel-kit-project.js";
import { enqueue } from "../reel-kit-worker.js";
import { on, seeing } from "./checking-world.js";
import { FOLDER, ID as HANDED, setup, episodeAs, listAll, reread } from "./episodes.js";
import { agentRun, finalPending, finishRun, localExported } from "./local-world.js";

const AT = "2026-10-22T10:00:00-05:00";
const LABEL = "Video of 22 Oct, 09:12 (Mac Studio)";
const answered = (state = "answered") => ({ state, guess: null, seen: "", came: "camera", by: "Sallie Ogden", on: "Mac Studio", at: AT, private: "no" });
const NAME = { text: "Pricing", placeholder: false };
const ALL = {
  raw: { kind: "raw", answer: answered(), name: NAME },
  finished: { kind: "finished", answer: answered(), name: NAME },
  unanswered: { version: 3, kind: null, answer: { state: "needs your answer", guess: "raw", seen: "", came: "camera", match: null }, label: LABEL },
  left: { version: 3, kind: null, answer: answered("not for brimm-video"), label: LABEL },
  session: { kind: "session", answer: { ...answered(), private: "yes" }, label: "Session, 22 Oct", session: { marked: AT, on: "Mac Studio", teachings: null, cleared: null } }
};
async function run(t, argv, over = {}) {
  const said = [];
  const code = await editMain(argv, { ...t.ctx.deps, ...over, say: (line) => said.push(line) });
  return { code, text: said.join("\n") };
}
const ID = "e-20261022-aaaaa1";
const made = (t, record, id = ID, name = "2026-10-22 ZZCLIENTZZ (Mac Studio)") => episodeAs(t, { id, name, record });
const planAs = (t, id, title, over = {}) => {
  const folder = join(t.root, "Episodes", `2026-11-04 ${id}`);
  mkdirSync(join(folder, "record"), { recursive: true });
  const record = { ...newPlannedEpisode({ id, machine: "Mac Studio", at: "2026-11-04T09:12:00-05:00", title, route: "script", voice: null, writer: { commit: "c709b57", on: "Mac Studio" } }), rev: 1, ...over };
  writeFileSync(recordFile(folder, 1), recordText(record));
  return { folder, name: `2026-11-04 ${id}`, record };
};
/** A video kept on this Mac and handed off (local-world.js; its id is HANDED), with the check of its copies in Dropbox still to come: { w, does, loses,
    checks }. `does` runs a command, which must end well, and gives the lines it said. `loses` has Dropbox lose the main video, whose copy on this Mac is
    gone too, so that no check can put it back, and gives its file's `name` and `back`, which puts it right. `checks` is the launch agent's run `later` ms
    after the check is due, and gives the notices it posted. */
async function handedOff() {
  const w = await localExported("raw");
  assert.equal(await finishRun(w), 0, w.t.said());
  const { entries, lastCopy } = finalPending(w, 1);
  const does = async (...words) => {
    const { code, said } = await on(seeing(w), ...words);
    assert.equal(code, 0, `${words.join(" ")}: ${said.join(" ")}`);
    return said;
  };
  const loses = () => {
    const { from, to } = entries.find((entry) => entry.to.endsWith(".mp4"));
    const bytes = readFileSync(to);
    for (const file of [from, to]) rmSync(file);
    return { name: basename(to), back: () => writeFileSync(to, bytes) };
  };
  const checks = async (later = 0) => (await agentRun(w, { at: lastCopy + LATE_CHECK_MS + 1 + later })).notices;
  return { w, does, loses, checks };
}
/** A record without what every write changes. */
const same = ({ rev, writer, archived, ...rest }) => rest;

describe("archive and unarchive", () => {
  for (const [what, record] of Object.entries(ALL)) {
    it(`archives a video (${what}) and brings it back as it was, writing only its record`, async () => {
      const t = setup();
      const found = made(t, record);
      const before = listAll(found.folder).filter((f) => !f.startsWith("record/"));
      const said = await run(t, ["archive", ID]);
      const name = ["raw", "finished"].includes(what) ? "Pricing" : record.label;
      assert.equal(said.code, 0, said.text);
      assert.match(said.text, / is archived\. Unarchive brings it back\.$/);
      assert.ok(said.text.includes(name) && !said.text.includes("ZZCLIENTZZ"), said.text);
      const now = reread(found);
      assert.equal(typeof now.archived.at, "string");
      assert.equal(now.rev, 2);
      assert.deepEqual(same(now), same(found.record));
      const again = await run(t, ["archive", ID]);
      assert.equal(again.code, 0);
      assert.match(again.text, / is archived already\.$/);
      assert.equal(reread(found).rev, 2);
      const back = await run(t, ["unarchive", ID]);
      assert.equal(back.code, 0, back.text);
      assert.match(back.text, / is back in your videos\.$/);
      assert.equal(reread(found).archived, null);
      assert.deepEqual(same(reread(found)), same(found.record));
      const not = await run(t, ["unarchive", ID]);
      assert.equal(not.code, 0);
      assert.match(not.text, / isn't archived\.$/);
      assert.equal(reread(found).rev, 3);
      assert.deepEqual(listAll(found.folder).filter((f) => !f.startsWith("record/")), before);
    });
  }
  it("refuses while a run is at work on the video, its HyperFrames copy's and Reel Kit's too, and writes nothing", async () => {
    for (const hold of [
      (t, f) => takeEpisodeLock(lockOf(t.home, f.name), "read", () => true),
      (t, f) => takeEpisodeLock(lockOf(t.home, f.name), "finish", () => true),
      (t, f) => takeEpisodeLock(workCopyLockOf(t.home, f.name), "workcopy", () => true),
      (t, f) => enqueue(t.home, { id: "q1", episode: ID, key: "main", version: null, mode: "lofi", job: "edit", at: "now", pid: 4242 }, () => true)
    ]) {
      const t = setup();
      const found = made(t, ALL.raw);
      mkdirSync(episodeWork(t.home, found.name), { recursive: true });
      hold(t, found);
      const said = await run(t, ["archive", ID], { alive: () => true });
      assert.equal(said.code, 1, said.text);
      assert.match(said.text, /^Studio is still at work on .*Pricing.*\. Archive it when that is done\.$/);
      assert.equal(reread(found).rev, 1);
    }
  });
  it("refuses while Reel Kit is working on the video, or rendering it, and takes it once that run has ended", async () => {
    const PID = 4242;
    const START = "Thu Oct 22 10:00:00 2026";
    // What the edit's studio.json says while each run is at work (reel-kit-worker.js statusOf, reel-kit-render.js renderingBy).
    const states = {
      "working on it": { state: "working", job: "edit", step: "cut", pid: PID, runner: { pid: PID, start: START } },
      "rendering it": { state: "ready", step: "", rendering: { pid: PID, start: START, at: AT } },
      "rendering it again": { state: "rendered", step: "", rendering: { pid: PID, start: START, at: AT } }
    };
    for (const [what, state] of Object.entries(states)) {
      const t = setup();
      const edit = entryOf({ key: "main", name: "Pricing main Reel Kit v1", mode: "hifi", version: 1, at: AT, machine: "Mac Studio", from: { file: "Pricing.mov", bytes: 12, modified: AT }, workingCopy: { bytes: 16, seconds: 60, fps: 30 } });
      const found = made(t, { ...ALL.raw, version: 4, app: { toolchain: PIN.version, projects: [edit] } });
      const dir = projectFolderOf(t.home, found.name, edit.name);
      mkdirSync(dir, { recursive: true });
      writeState(dir, state);
      const reelKit = { startOf: () => START };
      assert.deepEqual(await run(t, ["archive", ID], { alive: (pid) => pid === PID, reelKit }), { code: 1, text: "Studio is still at work on Pricing. Archive it when that is done." }, what);
      assert.equal(reread(found).rev, 1, what);
      assert.deepEqual(await run(t, ["archive", ID], { alive: () => false, reelKit }), { code: 0, text: "Pricing is archived. Unarchive brings it back." }, `once Studio is no longer ${what}`);
      assert.equal(reread(found).rev, 2, what);
    }
  });
  it("refuses a footage part on its own", async () => {
    const t = setup();
    const found = made(t, { version: 5, kind: null, label: LABEL, answer: answered("part"), partOf: { id: "e-20261104-ccccc1", as: "talking", shot: null, client: false } });
    const said = await run(t, ["archive", ID]);
    assert.deepEqual(said, { code: 1, text: `${LABEL} is footage for a planned video, so it isn't archived on its own.` });
    assert.equal(reread(found).rev, 1);
  });
  it("archives a plan as `plan … drop` does, and refuses one that has footage", async () => {
    const t = setup();
    const plan = planAs(t, "e-20261104-ccccc1", "Too many SKUs");
    assert.deepEqual(await run(t, ["archive", plan.record.id]), { code: 0, text: "Too many SKUs is archived. Unarchive brings it back." });
    assert.equal((await run(t, ["plan", plan.record.id])).text, 'The plan for "Too many SKUs" was dropped.');
    assert.deepEqual(await run(t, ["unarchive", plan.record.id]), { code: 0, text: "Too many SKUs is back in your videos." });
    made(t, { version: 5, kind: null, label: LABEL, answer: answered("part"), partOf: { id: plan.record.id, as: "talking", shot: null, client: false } });
    const said = await run(t, ["archive", plan.record.id]);
    assert.equal(said.code, 1);
    assert.match(said.text, /^"Too many SKUs" has footage: /);
    assert.equal(reread(plan).archived, null);
  });
  it("brings no plan back while another holds its title", async () => {
    const t = setup();
    const old = planAs(t, "e-20261104-ccccc1", "Too many SKUs", { archived: { at: AT } });
    planAs(t, "e-20261104-ccccc2", "too many  SKUs");
    assert.deepEqual(await run(t, ["unarchive", old.record.id]), { code: 1, text: "Another plan is called Too many SKUs now, so this one can't come back under that name." });
    assert.equal(reread(old).rev, 1);
  });
  it("refuses another Mac's video, and one Dropbox left in two copies, writing nothing", async () => {
    const t = setup();
    const away = made(t, { ...ALL.raw, version: 6, local: { on: "Sallie's laptop" } });
    const said = await run(t, ["archive", ID]);
    assert.equal(said.code, 1);
    assert.match(said.text, /Sallie's laptop/);
    assert.equal(reread(away).rev, 1);
    const u = setup();
    const two = made(u, ALL.raw);
    writeFileSync(join(two.folder, "record", "0001 (Mac Studio's conflicted copy 2026-10-28).json"), readFileSync(recordFile(two.folder, 1), "utf8").replace("Pricing", "Prices"));
    const files = listAll(two.folder);
    assert.equal((await run(u, ["archive", ID])).code, 1);
    assert.deepEqual(listAll(two.folder), files);
  });
  it("keeps every other command off an archived video", async () => {
    const t = setup();
    const found = made(t, { ...ALL.raw, archived: { at: AT } });
    assert.deepEqual(await run(t, ["name", ID, "Another name"]), { code: 1, text: ARCHIVED_WHY });
    assert.equal(reread(found).rev, 1);
  });
  it("gives up its name to a video that is not archived, and is still found by it when no other is, or to be unarchived", async () => {
    const t = setup();
    const OTHER = "e-20261023-bbbbb2";
    const old = made(t, ALL.raw);
    const kept = made(t, ALL.raw, OTHER, "2026-10-23 clip two (Mac Studio)");
    assert.match((await run(t, ["name", "Pricing", "x"])).text, /^More than one episode fits "Pricing"/);
    assert.equal((await run(t, ["archive", ID])).code, 0);
    const said = await run(t, ["name", "Pricing", "Pricing two"]);
    assert.equal(said.code, 0, said.text);
    assert.equal(reread(kept).name.text, "Pricing two");
    assert.equal((await run(t, ["name", OTHER, "Pricing"])).code, 0);
    assert.equal((await run(t, ["unarchive", "Pricing"])).code, 0);
    assert.equal(Boolean(reread(old).archived), false);
    // Alone with its name, it is found and refused in the gate's own words.
    assert.equal((await run(t, ["archive", ID])).code, 0);
    assert.equal((await run(t, ["archive", OTHER])).code, 0);
    assert.match((await run(t, ["name", ID, "x"])).text, /archived/);
    assert.match((await run(t, ["name", "Pricing", "x"])).text, /^More than one episode fits/);
  });
  it("is not in \"How far is it?\" while it is archived, asked with no words or by its name, and is again once it is back", async () => {
    const t = setup();
    // Each video's last run left a result here, whose next step the gate refuses while the video is archived.
    const ran = (found, next) => {
      mkdirSync(episodeWork(t.home, found.name), { recursive: true });
      writeFileSync(resultFile(t.home, found.name, "bring"), JSON.stringify({ version: 1, command: "bring", started: t.now() - 120000, ended: t.now() - 60000, ok: true, made: [], failed: [], next }));
    };
    const old = made(t, ALL.raw);
    const kept = made(t, { ...ALL.raw, name: { text: "Budget", placeholder: false } }, "e-20261023-bbbbb2", "2026-10-23 clip two (Mac Studio)");
    ran(old, 'Say "open Pricing".');
    ran(kept, 'Say "open Budget".');
    const oldLine = `${old.name}: bring ended 1 minute ago. Say "open Pricing".`;
    const keptLine = `${kept.name}: bring ended 1 minute ago. Say "open Budget".`;
    const nothing = "Nothing is running, and nothing is waiting.";
    assert.deepEqual(await run(t, ["status"]), { code: 0, text: `${oldLine}\n${keptLine}` });
    assert.equal((await run(t, ["archive", ID])).code, 0);
    assert.deepEqual(await run(t, ["status"]), { code: 0, text: keptLine });
    for (const words of ["Pricing", ID, old.name]) assert.deepEqual(await run(t, ["status", words]), { code: 0, text: nothing }, words);
    assert.deepEqual(await run(t, ["status", "Budget"]), { code: 0, text: keptLine });
    // Nor when Dropbox left it in two copies: its record in force is archived still.
    const copy = join(old.folder, "record", "0002 (Mac Studio's conflicted copy 2026-10-28).json");
    writeFileSync(copy, readFileSync(recordFile(old.folder, 2), "utf8").replace("Pricing", "Prices"));
    assert.deepEqual(await run(t, ["status"]), { code: 0, text: keptLine });
    rmSync(copy);
    assert.equal((await run(t, ["archive", kept.record.id])).code, 0);
    assert.deepEqual(await run(t, ["status"]), { code: 0, text: nothing });
    assert.equal((await run(t, ["unarchive", ID])).code, 0);
    assert.deepEqual(await run(t, ["status"]), { code: 0, text: oldLine });
    // A plan she dropped is archived as a video is.
    const plan = planAs(t, "e-20261104-ccccc1", "Too many SKUs");
    ran(plan, 'Say "show me the plan for Too many SKUs".');
    assert.match((await run(t, ["status"])).text, /Too many SKUs/);
    assert.equal((await run(t, ["plan", plan.record.id, "drop"])).code, 0);
    assert.deepEqual(await run(t, ["status"]), { code: 0, text: oldLine });
  });
  it("still says there a problem the check of its copies in Dropbox found, which the notice of it sends her there to see, and nothing else of it", async () => {
    const nothing = ["Nothing is running, and nothing is waiting."];
    for (const when of ["before the check", "after the check"]) {
      const { w, does, loses, checks } = await handedOff();
      if (when === "before the check") {
        await does("archive", HANDED);
        assert.deepEqual(await does("status"), nothing, "its check is still to come");
      }
      const lost = loses();
      assert.deepEqual(await checks(), [problemNotice("Pricing: what to charge?")], when);
      if (when === "after the check") await does("archive", HANDED);
      const problem = `${FOLDER}: the check of its copies in Dropbox found a problem: ${lost.name} in final/ is not whole in Dropbox (it is not there), and its copy on this Mac is gone, so it could not be put back. The exports stay in Downloads. Ask Jason.`;
      for (const words of [[], [FOLDER], [HANDED]]) assert.deepEqual(await does("status", ...words), [problem], `archived ${when}: status ${words.join(" ")}`);
      // Once the copy is whole again the next check passes, and nothing of the video is said.
      lost.back();
      await checks(60 * 60 * 1000);
      assert.equal(finalPending(w, 1), null, when);
      assert.deepEqual(await does("status"), nothing, `archived ${when}, and put right`);
      w.t.done();
    }
  });
  it("says such a problem of an archived session by its label, with none of the problem's own words, which name its files", async () => {
    const { w, does, loses, checks } = await handedOff();
    loses();
    await checks();
    await does("kind", FOLDER, "session", "--private", "yes", "--again");
    await does("archive", HANDED);
    assert.deepEqual(await does("status"), ["Session, 2026-10-14 (3fa9c1): the check of its copies in Dropbox found a problem, and Studio checks them again in a few minutes."]);
    w.t.done();
  });
  it("is not named among the videos there are when no name fits what she said, and is again once it is back", async () => {
    const t = setup();
    const old = made(t, ALL.raw);
    const kept = made(t, { ...ALL.raw, name: { text: "Budget", placeholder: false } }, "e-20261023-bbbbb2", "2026-10-23 clip two (Mac Studio)");
    made(t, ALL.left, "e-20261024-ddddd3", "2026-10-24 clip three (Mac Studio)");
    const left = `${LABEL} (ddddd3)`;
    const plan = planAs(t, "e-20261104-ccccc1", "Too many SKUs");
    // What each command says of a name that fits none: the same for one an archived video takes, and for unarchive.
    const says = async (names, what) => {
      const text = names ? `No episode fits "nothing fits this". The episodes are: ${names}.` : "There are no episodes yet.";
      for (const words of [["name", "nothing fits this", "x"], ["which", "nothing fits this"], ["archive", "nothing fits this"], ["unarchive", "nothing fits this"]]) assert.deepEqual(await run(t, words), { code: 1, text }, `${what}: ${words[0]}`);
    };
    await says(`${plan.name}, ${left}, ${kept.name} and ${old.name}`, "none archived");
    assert.equal((await run(t, ["archive", ID])).code, 0);
    await says(`${plan.name}, ${left} and ${kept.name}`, "a video archived");
    // Nor when Dropbox left it in two copies: its record in force is archived still.
    const copy = join(old.folder, "record", "0002 (Mac Studio's conflicted copy 2026-10-28).json");
    writeFileSync(copy, readFileSync(recordFile(old.folder, 2), "utf8").replace("Pricing", "Prices"));
    await says(`${plan.name}, ${left} and ${kept.name}`, "in two copies");
    rmSync(copy);
    // One she left alone, and a plan she dropped, as well.
    assert.equal((await run(t, ["archive", "e-20261024-ddddd3"])).code, 0);
    assert.equal((await run(t, ["plan", plan.record.id, "drop"])).code, 0);
    await says(kept.name, "one left");
    assert.equal((await run(t, ["archive", kept.record.id])).code, 0);
    await says("", "all archived");
    assert.equal((await run(t, ["unarchive", ID])).code, 0);
    await says(old.name, "back");
  });
  it("is in the help, and gives it for words it does not know", async () => {
    const t = setup();
    for (const name of ["archive", "unarchive"]) {
      assert.match(HELP, new RegExp(`node edit\\.js ${name} "<video>"`));
      assert.equal((await run(t, [name])).code !== 0, true);
      assert.equal((await run(t, [name, ID, "extra"])).code, 2);
    }
  });
});
