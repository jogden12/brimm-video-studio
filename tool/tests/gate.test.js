// The gate (gate.js): which commands may run for a video not yet answered, and for a client or group session whose mark is not
// cleared. It is pure: the command's name, the record and the command's words are all it is given, and it reads nothing.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { UNSCOPED, REELKIT_UNSCOPED, UNANSWERED, SESSION, SESSION_TAUGHT, PLANNED, FOOTAGE, ARCHIVED, ARCHIVED_WHY, gateFor, heldGateFor, namesNoEpisode, printWhy, gated } from "../gate.js";
import { COMMAND_NAMES } from "../edit.js";
import { newPlannedEpisode } from "../episode.js";

const AT = "2026-10-22T10:00:00-05:00";
const WAITING = "This video is waiting for its answer: say what it is first.";
const LEFT = "You said to leave this video: it is not for BRIMM Video Studio. To have it read, say what it is.";
const NOT_FOR_SESSION = "This is a client or group session: that is not done for one.";
const TEACHINGS_OFF = "Teachings from sessions are not turned on for this Mac yet: ask Jason.";
const REEL_NOT_AGREED = "A Reel is cut from a session only once you have noted the client's agreement.";

const unanswered = { kind: null, answer: { state: "needs your answer" } };
const session = (over = {}) => ({ kind: "session", answer: { state: "answered" }, session: { marked: AT, cleared: null }, ...over });
const finished = { kind: "finished", answer: { state: "answered" } };
/** A planned episode, whole (episode.js isPlannedRecord): the one record with no kind that is not gated. */
const PLAN = newPlannedEpisode({ id: "e-20261104-3fa9c1", machine: "Mac Studio", at: "2026-11-04T09:12:00-05:00", title: "Too many SKUs", route: "script", voice: null, writer: { commit: "c709b57", on: "Mac Studio" } });
const ON = { teachingsOn: true };
const OFF = { teachingsOn: false };

describe("the gate's lists", () => {
  it("are the commands the design names, each list holding the one before it", () => {
    assert.deepEqual(UNSCOPED, ["episodes", "status", "behind", "update", "retry", "look", "guide", "prompts"]);
    // Of `reelkit`, only these words name no episode (plan Task 11): every other word of it names one and is gated.
    assert.deepEqual(REELKIT_UNSCOPED, ["install", "status", "style"]);
    assert.deepEqual(UNANSWERED, ["kind", "leave", "which", "show", "resolve", "archive", "unarchive"]);
    assert.deepEqual(SESSION, [...UNANSWERED, "name"]);
    assert.deepEqual(SESSION_TAUGHT, [...SESSION, "teachings", "principles", "ideas", "finish", "reel", "render", "read"]);
  });
  it("have a list of a planned episode's own (PR H4), apart from the three that hold the one before: plan, name, (PR H5b) join, (PR H6) app, (the final review) resolve and (spec 2026-12-15) restyle, and no command that needs footage", () => {
    assert.deepEqual(PLANNED, ["plan", "name", "join", "app", "resolve", "restyle", "archive", "unarchive"]);
    for (const list of [UNSCOPED, UNANSWERED, SESSION_TAUGHT]) assert.ok(!list.includes("plan"), "plan runs for a plan alone: it is in none of the lists of a video not yet answered or a session");
    // `resolve` runs for a video not yet answered too (it sorts out a conflict of any episode), as `archive` and `unarchive` do: both lists share them.
    for (const name of PLANNED) assert.ok(!UNSCOPED.includes(name) && (["resolve", "archive", "unarchive"].includes(name) || !UNANSWERED.includes(name)), `${name} is no command of the lists before it`);
  });
  it("hold no command of the unscoped list, which name no episode", () => {
    for (const list of [UNANSWERED, SESSION, SESSION_TAUGHT]) for (const name of UNSCOPED) assert.ok(!list.includes(name), name);
  });
});

describe("the gate and refs (PR H3)", () => {
  it("has refs in none of the lists: `refs use` names an episode and is refused as app is, while refs and refs look name none, so the gate is never asked of them", () => {
    assert.ok(COMMAND_NAMES.includes("refs"));
    for (const list of [UNSCOPED, UNANSWERED, SESSION, SESSION_TAUGHT]) assert.ok(!list.includes("refs"));
    for (const record of [unanswered, { kind: null, answer: { state: "not for brimm-video" } }, session()]) {
      for (const on of [ON, OFF]) assert.equal(gateFor("refs", record, on, ["use", "Pricing talk", "blue carousel"]), gateFor("app", record, on), JSON.stringify(record));
    }
    assert.equal(gateFor("refs", unanswered, ON), WAITING);
    assert.equal(gateFor("refs", session(), ON), NOT_FOR_SESSION);
    assert.equal(gateFor("refs", finished, OFF), "");
  });
});

describe("the gate and plan (PR H4)", () => {
  it("has plan in none of the lists of a video not yet answered or a session: it is refused them as app is, and runs for a planned episode and an answered video alone", () => {
    assert.ok(COMMAND_NAMES.includes("plan"));
    for (const list of [UNSCOPED, UNANSWERED, SESSION, SESSION_TAUGHT]) assert.ok(!list.includes("plan"));
    for (const record of [unanswered, { kind: null, answer: { state: "not for brimm-video" } }, session()]) {
      for (const on of [ON, OFF]) assert.equal(gateFor("plan", record, on, ["Pricing talk"]), gateFor("app", record, on), JSON.stringify(record));
    }
    assert.equal(gateFor("plan", unanswered, ON), WAITING);
    assert.equal(gateFor("plan", session(), ON), NOT_FOR_SESSION);
    assert.equal(gateFor("plan", finished, OFF), "", "an answered video is let through, and plan says it is no plan");
  });
  it("has the planned episode's own list: plan, name, join, (PR H6) app, (the final review) resolve and (spec 2026-12-15) restyle run, leave says how to drop a plan, and every other command is refused as the plan is not made from its footage yet", () => {
    assert.deepEqual(PLANNED, ["plan", "name", "join", "app", "resolve", "restyle", "archive", "unarchive"]);
    for (const name of COMMAND_NAMES) assert.equal(gateFor(name, PLAN, OFF) === "", UNSCOPED.includes(name) || PLANNED.includes(name), name);
    assert.equal(gateFor("leave", PLAN, OFF), 'To drop a plan, say "drop the plan for Too many SKUs".');
    assert.equal(gateFor("open", PLAN, OFF), '"Too many SKUs" is a planned video, and it isn\'t made from its footage yet.');
  });
  it("walks a plan kept on one Mac (Phase 3, L2: layout 6 with `local`) as it walks a plan at layout 5: it is not gated, and the same commands run", () => {
    const local = { ...PLAN, version: 6, local: { on: "Mac Studio" } };
    assert.equal(gated(local), false);
    for (const name of [...COMMAND_NAMES, "somethingNew"]) for (const on of [ON, OFF]) assert.equal(gateFor(name, local, on), gateFor(name, PLAN, on), name);
    for (const name of PLANNED) assert.equal(gateFor(name, local, OFF), "", name);
    assert.equal(gateFor("leave", local, OFF), 'To drop a plan, say "drop the plan for Too many SKUs".');
    assert.equal(gateFor("open", local, OFF), '"Too many SKUs" is a planned video, and it isn\'t made from its footage yet.');
  });
  it("gates a plan whose `local` it cannot read, or that holds `local` below layout 6, as a video not yet answered: it only claims to be planned", () => {
    for (const record of [{ ...PLAN, version: 6, local: {} }, { ...PLAN, version: 6, local: { on: "" } }, { ...PLAN, local: { on: "Mac Studio" } }, { ...PLAN, version: 6 }]) {
      assert.equal(gated(record), true, JSON.stringify(record.local));
      for (const name of ["plan", "name", "join", "app"]) assert.equal(gateFor(name, record, OFF), WAITING, `${name} ${JSON.stringify(record.local)}`);
    }
  });
});

describe("the gate and footage (PR H5a)", () => {
  const left = { kind: null, answer: { state: "not for brimm-video" } };
  /** A part: a dropped video answered as footage for a planned video. It has no kind, as a video waiting has none. */
  const part = { kind: null, answer: { state: "part" }, partOf: { id: "e-20261104-3fa9c1", as: "b-roll", shot: 2, client: false } };
  const cleared = { at: AT, on: "Mac Studio", to: "Sallie Ogden", confirmed: "dialog" };
  it("has a list of its own, footage alone, apart from the lists of a video not yet answered: it is in none of them", () => {
    assert.deepEqual(FOOTAGE, ["footage"]);
    for (const list of [UNSCOPED, UNANSWERED, SESSION, SESSION_TAUGHT, PLANNED]) assert.ok(!list.includes("footage"), "footage runs for a record with no kind alone, and for no session or plan");
    assert.deepEqual(UNANSWERED, ["kind", "leave", "which", "show", "resolve", "archive", "unarchive"], "the list of a video not yet answered is as it was");
    assert.ok(COMMAND_NAMES.includes("footage"));
  });
  it("lets footage run for a record with no kind: a video waiting for its answer, one left alone, and a part, which it takes back", () => {
    for (const record of [unanswered, left, part, {}, { kind: null }]) for (const on of [ON, OFF]) assert.equal(gateFor("footage", record, on), "", JSON.stringify(record));
  });
  it("refuses footage for a session whose mark is not cleared, with teachings on or off, in the gate's words", () => {
    for (const record of [session(), { kind: "session" }, { kind: "episode", session: { marked: AT, cleared: null } }, { kind: "finished", session: { marked: AT, cleared: "no" } }]) {
      for (const on of [ON, OFF]) assert.equal(gateFor("footage", record, on, ["Session, 2026-10-22", "Too many SKUs", "talking", "--client", "no"]), NOT_FOR_SESSION, JSON.stringify(record));
    }
  });
  it("refuses footage for a planned episode, which has no video to be footage, in the words it refuses every other command", () => {
    for (const on of [ON, OFF]) assert.equal(gateFor("footage", PLAN, on), '"Too many SKUs" is a planned video, and it isn\'t made from its footage yet.');
  });
  it("refuses footage for a video held beside a session, in HELD's words, as it refuses every command but the unanswered ones", () => {
    const HELD = "This video is a version of a client or group session: answer it as a session too, or ask Jason.";
    assert.equal(heldGateFor("footage"), HELD);
    for (const name of UNANSWERED) assert.equal(heldGateFor(name), "", name);
    for (const name of UNSCOPED) assert.equal(heldGateFor(name), "", name);
  });
  it("lets an answered record that is not a session through footage, with a cleared session, and the command says it is answered", () => {
    for (const record of [finished, session({ session: { marked: AT, cleared } }), { kind: "episode" }, { kind: "short video" }]) assert.equal(gateFor("footage", record, OFF), "", JSON.stringify(record));
  });
  it("is footage alone that a record with no kind is let through beyond the list of a video not yet answered", () => {
    for (const name of [...COMMAND_NAMES, "somethingNew"]) {
      if (UNSCOPED.includes(name)) continue;
      for (const record of [unanswered, part]) assert.equal(gateFor(name, record, ON) === "", UNANSWERED.includes(name) || FOOTAGE.includes(name), `${name} ${JSON.stringify(record)}`);
      assert.equal(gateFor(name, left, ON) === "", UNANSWERED.includes(name) || FOOTAGE.includes(name), `${name} left alone`);
    }
  });
});

describe("the gate and the join (PR H5b)", () => {
  const left = { kind: null, answer: { state: "not for brimm-video" } };
  const part = { kind: null, answer: { state: "part" }, partOf: { id: "e-20261104-3fa9c1", as: "talking", shot: null, client: false } };
  it("has join in the planned episode's list alone: it is in none of the lists of a video not yet answered, a session or footage", () => {
    assert.ok(PLANNED.includes("join") && COMMAND_NAMES.includes("join"));
    for (const list of [UNSCOPED, UNANSWERED, SESSION, SESSION_TAUGHT, FOOTAGE]) assert.ok(!list.includes("join"), "join is the detached run that makes a plan its video: no other record with no kind runs it");
  });
  it("lets join run for a plan, and refuses it for a video waiting, one left alone, a part and a session, in the gate's words, as it refuses workcopy", () => {
    for (const on of [ON, OFF]) {
      assert.equal(gateFor("join", PLAN, on), "");
      for (const record of [unanswered, part]) assert.equal(gateFor("join", record, on), gateFor("workcopy", record, on), JSON.stringify(record));
      assert.equal(gateFor("join", left, on), gateFor("workcopy", left, on));
      assert.equal(gateFor("join", session(), on), gateFor("workcopy", session(), on));
    }
    assert.equal(gateFor("join", unanswered, ON), WAITING);
    assert.equal(gateFor("join", session(), ON), NOT_FOR_SESSION);
  });
  it("lets an answered video through join, which says it is made from its footage already", () => {
    assert.equal(gateFor("join", finished, OFF), "");
  });
});

describe("gateFor, a video waiting for its answer", () => {
  it("lets through only the commands that answer it, leave it, show where it is or sort out its files", () => {
    for (const name of ["kind", "leave", "which", "show", "resolve"]) assert.equal(gateFor(name, unanswered, ON), "", name);
  });
  it("refuses every other command, with teachings on or off, in the same words, which name no episode", () => {
    for (const name of ["open", "bring", "name", "title", "reel", "reels", "ask", "finish", "spell", "graphic", "teachings", "principles", "ideas", "render", "read", "free"]) {
      assert.equal(gateFor(name, unanswered, ON), WAITING, name);
      assert.equal(gateFor(name, unanswered, OFF), WAITING, name);
    }
  });
  it("is gated whatever its answer says, a video left alone (the stored state \"not for brimm-video\") included, which is refused in words of its own", () => {
    const left = { kind: null, answer: { state: "not for brimm-video" } };
    for (const name of ["open", "ask", "finish", "reel", "teachings", "somethingNew"]) {
      assert.equal(gateFor(name, left, ON), LEFT, name);
      assert.equal(gateFor(name, left, OFF), LEFT, name);
    }
    for (const name of UNANSWERED) assert.equal(gateFor(name, left, ON), "", name);
    // Only an answer that says it was left is told so: a missing, unreadable or other answer is a video waiting.
    for (const answer of [undefined, null, "not for brimm-video", {}, { state: "needs your answer" }, { state: "answered" }]) {
      assert.equal(gateFor("open", { kind: null, answer }, ON), WAITING, JSON.stringify(answer));
    }
  });
  it("is gated though it holds no answer at all: a record with no kind is a record not answered", () => {
    assert.equal(gateFor("ask", { kind: null }, ON), WAITING);
    assert.equal(gateFor("ask", {}, ON), WAITING);
    assert.equal(gateFor("ask", null, ON), WAITING);
  });
  it("is gated by a kind this BRIMM Video Studio does not know, which it cannot say is not an unanswered video", () => {
    assert.equal(gateFor("ask", { kind: "podcast" }, ON), WAITING);
  });
});

describe("the gate walks every command", () => {
  it("is in a list, or refused, for an unanswered and a session record", () => {
    for (const name of COMMAND_NAMES) {
      const scoped = !UNSCOPED.includes(name);
      if (!scoped) continue;
      const waiting = gateFor(name, { kind: null, answer: { state: "needs your answer" } }, { teachingsOn: true });
      assert.equal(waiting === "", UNANSWERED.includes(name) || FOOTAGE.includes(name), name);
      const marked = gateFor(name, { kind: "session", session: { marked: AT, cleared: null } }, { teachingsOn: false });
      assert.equal(marked === "", SESSION.includes(name), name);
    }
  });
  it("leaves the commands that name no episode alone, whatever the record", () => {
    for (const name of UNSCOPED) for (const record of [unanswered, session(), finished]) assert.equal(gateFor(name, record, OFF), "", name);
    // And `reelkit`'s words that name none: its setup and her style pack. Its other words are gated as any command is.
    for (const words of [["install", "/a"], ["--now", "install", "/a"], ["status"], ["style"]]) {
      assert.equal(namesNoEpisode("reelkit", words), true, words.join(" "));
      for (const record of [unanswered, session(), finished, PLAN]) assert.equal(gateFor("reelkit", record, OFF, words), "", words.join(" "));
    }
    for (const words of [["start", "Talk", "main"], ["status", "Talk"], ["note", "Talk"], ["go", "Talk"], ["revise", "Talk"], ["resume", "Talk"], ["--now", "2026-10-20 Talk (Mac Studio)", "start"]]) {
      assert.equal(gateFor("reelkit", unanswered, ON, words), WAITING, words.join(" "));
      assert.equal(gateFor("reelkit", session(), ON, words), NOT_FOR_SESSION, words.join(" "));
      assert.equal(heldGateFor("reelkit", words), heldGateFor("open"), words.join(" "));
    }
  });
  it("refuses a command added later and named in no list", () => {
    assert.notEqual(gateFor("somethingNew", { kind: null, answer: { state: "needs your answer" } }, {}), "");
    assert.equal(gateFor("somethingNew", session(), ON), NOT_FOR_SESSION);
  });
});

describe("gateFor, a client or group session whose mark is not cleared", () => {
  it("lets through the commands of the first list, and name, with teachings on or off", () => {
    for (const name of SESSION) for (const on of [ON, OFF, {}]) assert.equal(gateFor(name, session(), on), "", name);
  });
  it("refuses a command never run for one, whether teachings are on or off, and names no episode", () => {
    for (const name of ["open", "bring", "title", "reels", "ask", "spell", "graphic", "free", "somethingNew"]) {
      assert.equal(gateFor(name, session(), ON), NOT_FOR_SESSION, name);
      assert.equal(gateFor(name, session(), OFF), NOT_FOR_SESSION, name);
    }
  });
  it("refuses the commands that read it for its teachings until this Mac's gate is on", () => {
    for (const name of ["teachings", "principles", "ideas", "finish", "read"]) {
      assert.equal(gateFor(name, session(), OFF), TEACHINGS_OFF, name);
      assert.equal(gateFor(name, session(), {}), TEACHINGS_OFF, name);
      assert.equal(gateFor(name, session(), ON), "", name);
    }
  });
  it("says, when this Mac's gate was turned on 90 days ago or more, that it lapsed, in words of its own", () => {
    const LAPSED = "Teachings from sessions were turned on more than 90 days ago on this Mac: ask Jason to check the training setting again.";
    for (const name of ["teachings", "principles", "ideas", "finish", "read"]) {
      assert.equal(gateFor(name, session(), { teachingsOn: false, lapsed: true }), LAPSED, name);
      assert.equal(gateFor(name, session(), { teachingsOn: true, lapsed: true }), "", name);
    }
    assert.equal(gateFor("reel", session(), { teachingsOn: false, lapsed: true }, ["Session, 2026-10-22", "make", "1"]), LAPSED);
    assert.equal(gateFor("open", session(), { teachingsOn: false, lapsed: true }), NOT_FOR_SESSION);
  });
  it("lets teachings --transcript-only through with the gate off, since nothing of it goes to Claude, and teachings alone not", () => {
    for (const on of [OFF, {}, { teachingsOn: false, lapsed: true }, ON]) assert.equal(gateFor("teachings", session(), on, ["Session, 2026-10-22", "--transcript-only"]), "", JSON.stringify(on));
    assert.equal(gateFor("teachings", session(), OFF, ["Session, 2026-10-22"]), TEACHINGS_OFF);
    assert.equal(gateFor("principles", session(), OFF, ["Session, 2026-10-22", "--transcript-only"]), TEACHINGS_OFF);
    assert.equal(gateFor("teachings", unanswered, ON, ["Video of 22 Oct, 10:00 (Mac Studio)", "--transcript-only"]), WAITING);
  });
  it("refuses reel and render, with teachings off, in the words of the gate not being on", () => {
    assert.equal(gateFor("reel", session(), OFF, ["Session, 2026-10-22", "make", "1"]), TEACHINGS_OFF);
    assert.equal(gateFor("render", session(), OFF, ["Session, 2026-10-22", "reel", "1"]), TEACHINGS_OFF);
  });
  it("is gated by a mark without a kind of session, as a session is gated by a kind without a mark", () => {
    // A mark is what the record says, whatever kind it is in; a kind of session with no mark at all is a session not cleared.
    assert.equal(gateFor("open", { kind: "episode", session: { marked: AT, cleared: null } }, ON), NOT_FOR_SESSION);
    assert.equal(gateFor("open", { kind: "finished", session: { marked: AT } }, ON), NOT_FOR_SESSION);
    assert.equal(gateFor("open", { kind: "session" }, ON), NOT_FOR_SESSION);
    assert.equal(gateFor("open", { kind: "session", session: null }, ON), NOT_FOR_SESSION);
    assert.equal(gateFor("open", { kind: "session", session: "yes" }, ON), NOT_FOR_SESSION);
  });
});

describe("gateFor, a session whose mark is cleared, and the records of every other kind", () => {
  const cleared = { at: AT, on: "Mac Studio", to: "Sallie Ogden", confirmed: "dialog" };
  it("lets a cleared session through every command, as the kind it is, but Reel Kit's", () => {
    // Reel Kit is refused for every session, cleared or not (plan Decision 9: session clips are not built yet), but its words that name no episode.
    for (const name of COMMAND_NAMES) assert.equal(gateFor(name, session({ session: { marked: AT, cleared } }), OFF), name === "reelkit" ? NOT_FOR_SESSION : "", name);
    assert.equal(gateFor("reelkit", session({ session: { marked: AT, cleared } }), ON, ["start", "Session", "reel", "1", "--mode", "lofi"]), NOT_FOR_SESSION);
    assert.equal(gateFor("reelkit", session({ session: { marked: AT, cleared } }), ON, ["status"]), "");
    // A video once marked a session and cleared to another kind is no session: it goes on to the command.
    assert.equal(gateFor("reelkit", { kind: "raw", session: { marked: AT, cleared } }, ON, ["start", "Talk", "main"]), "");
    assert.equal(gateFor("open", { kind: "session", session: { marked: AT, cleared } }, OFF), "");
  });
  it("counts a mark as cleared only when it holds the dialog's confirmation: nothing else clears it", () => {
    for (const bad of ["no", "yes", true, 1, {}, { at: "x" }, { at: AT, on: "Mac Studio", to: "Sallie Ogden" }, { confirmed: "yes" }, { confirmed: true }, { confirmed: "Dialog" }, []]) {
      assert.equal(gateFor("open", session({ session: { marked: AT, cleared: bad } }), ON), NOT_FOR_SESSION, JSON.stringify(bad));
      assert.equal(gateFor("open", { kind: "episode", session: { marked: AT, cleared: bad } }, ON), NOT_FOR_SESSION, JSON.stringify(bad));
    }
    assert.equal(gateFor("open", session({ session: { marked: AT, cleared: { confirmed: "dialog" } } }), ON), "");
  });
  it("lets an answered record that is not a session through every command, teachings on or off", () => {
    for (const kind of ["finished", "raw", "short video", "episode"]) {
      for (const name of [...COMMAND_NAMES, "teachings", "render", "read", "somethingNew"]) {
        assert.equal(gateFor(name, { kind, answer: { state: "answered" } }, OFF), "", `${kind} ${name}`);
        assert.equal(gateFor(name, { kind }, OFF), "", `${kind} ${name}`);
      }
    }
  });
  it("keeps a record from before the switch, of kind 'episode' and no session, as it was", () => {
    for (const name of COMMAND_NAMES) assert.equal(gateFor(name, { kind: "episode", session: undefined }, OFF), "", name);
  });
});

describe("gateFor, a Reel cut from a session", () => {
  const agreed = (...ns) => session({ session: { marked: AT, cleared: null, agreed: ns.map((n) => ({ n, at: AT.slice(0, 10) })) } });
  const LABEL = "Session, 2026-10-22";
  /** On, and asked to find the episode by what the first word says: the label, as findEpisode was asked it. */
  const TAUGHT = { teachingsOn: true, said: LABEL };
  it("passes reel only as 'make <n>' of a Reel recorded as agreed", () => {
    assert.equal(gateFor("reel", agreed(2), TAUGHT, [LABEL, "make", "2"]), "");
    assert.equal(gateFor("reel", agreed(1, 2), TAUGHT, [LABEL, "make", "1"]), "");
    assert.equal(gateFor("reel", agreed(2), TAUGHT, [LABEL, "make", "1"]), REEL_NOT_AGREED);
    assert.equal(gateFor("reel", agreed(), TAUGHT, [LABEL, "make", "1"]), REEL_NOT_AGREED);
  });
  it("passes reel as '<n> --client-agreed', the dialog's own, whether or not the Reel is recorded yet", () => {
    assert.equal(gateFor("reel", agreed(), TAUGHT, [LABEL, "2", "--client-agreed"]), "");
    assert.equal(gateFor("reel", session(), TAUGHT, [LABEL, "2", "--client-agreed"]), "");
  });
  it("passes render only as 'reel <n>' of a Reel recorded as agreed", () => {
    assert.equal(gateFor("render", agreed(3), TAUGHT, [LABEL, "reel", "3"]), "");
    assert.equal(gateFor("render", agreed(3), TAUGHT, [LABEL, "reel", "2"]), REEL_NOT_AGREED);
    assert.equal(gateFor("render", session(), TAUGHT, [LABEL, "reel", "3"]), REEL_NOT_AGREED);
  });
  it("counts the words only when the first is the very word the episode was asked for, never a verb of today's reel", () => {
    // `reel drop 14 --client-agreed` is today's reel, naming the episode "14": its first word, "drop", is not the label.
    assert.equal(gateFor("reel", session(), { teachingsOn: true, said: "14" }, ["drop", "14", "--client-agreed"]), REEL_NOT_AGREED);
    assert.equal(gateFor("reel", agreed(2), { teachingsOn: true, said: "14" }, ["drop", "make", "2"]), REEL_NOT_AGREED);
    // `reel pick` is gone from the command (it is the help and 2, plan PR 5), but the gate knows no verbs, only the words of a Reel she
    // has agreed: the words of the verb that went are refused as they were, so that a session's Reel is never reached by them.
    assert.equal(gateFor("reel", session(), { teachingsOn: true, said: "14" }, ["pick", "14", "--client-agreed"]), REEL_NOT_AGREED);
    assert.equal(gateFor("reel", agreed(2), { teachingsOn: true, said: "14" }, ["pick", "make", "2"]), REEL_NOT_AGREED);
    assert.equal(gateFor("reel", agreed(2), { teachingsOn: true, said: "other" }, [LABEL, "make", "2"]), REEL_NOT_AGREED);
    assert.equal(gateFor("render", agreed(2), { teachingsOn: true, said: "other" }, [LABEL, "reel", "2"]), REEL_NOT_AGREED);
  });
  it("counts no words at all when it is not told which episode was asked for: it errs toward refusing", () => {
    assert.equal(gateFor("reel", agreed(2), ON, [LABEL, "make", "2"]), REEL_NOT_AGREED);
    assert.equal(gateFor("reel", session(), ON, [LABEL, "2", "--client-agreed"]), REEL_NOT_AGREED);
    assert.equal(gateFor("render", agreed(2), ON, [LABEL, "reel", "2"]), REEL_NOT_AGREED);
    assert.equal(gateFor("reel", agreed(2), { teachingsOn: true, said: undefined }, [LABEL, "make", "2"]), REEL_NOT_AGREED);
  });
  it("refuses any other words: today's drop and the pick that is gone, no words, extra words, a number that is not a whole one", () => {
    const words = [[], [LABEL], ["drop", LABEL, "2"], ["pick", LABEL, "2"], [LABEL, "drop", "2"], [LABEL, "pick", "2"], [LABEL, "make"], [LABEL, "make", "2", "3"], [LABEL, "make", "2", "--no-play"],
      [LABEL, "make", "0"], [LABEL, "make", "-1"], [LABEL, "make", "1.5"], [LABEL, "make", "two"], [LABEL, "2"], [LABEL, "--client-agreed", "2"], [LABEL, "2", "--client-agreed", "extra"],
      [LABEL, "2", "--client-agreed", "make", "1"], ["x", LABEL, "make", "2"], [LABEL, "make", "02"], [LABEL, "make", "2 "]];
    for (const these of words) assert.equal(gateFor("reel", agreed(2, 0, -1, 1), TAUGHT, these), REEL_NOT_AGREED, JSON.stringify(these));
    for (const these of [[], [LABEL], [LABEL, "2"], [LABEL, "reel"], [LABEL, "reel", "2", "3"], [LABEL, "make", "2"], [LABEL, "reel", "x"], [LABEL, "reel", "02"]]) {
      assert.equal(gateFor("render", agreed(2), TAUGHT, these), REEL_NOT_AGREED, JSON.stringify(these));
    }
  });
  it("takes an agreement only as a list of { n, at }: a missing list, or one that is not a list, agrees to nothing", () => {
    for (const bad of [undefined, null, "all", { n: 2 }, 2, [2], [null], ["2"], [{ at: AT.slice(0, 10) }], [{ n: "2" }]]) {
      assert.equal(gateFor("reel", session({ session: { marked: AT, cleared: null, agreed: bad } }), TAUGHT, [LABEL, "make", "2"]), REEL_NOT_AGREED, JSON.stringify(bad));
    }
    assert.equal(gateFor("reel", session({ session: undefined }), TAUGHT, [LABEL, "make", "2"]), REEL_NOT_AGREED, "a kind of session and no mark agrees to nothing");
  });
  it("reads a detached run's words as the command's, the episode's folder after --now standing for its label", () => {
    assert.equal(gateFor("reel", agreed(2), TAUGHT, ["--now", LABEL, "make", "2"]), "");
    assert.equal(gateFor("reel", agreed(2), TAUGHT, ["--now", LABEL, "make", "1"]), REEL_NOT_AGREED);
    assert.equal(gateFor("render", agreed(2), TAUGHT, ["--now", LABEL, "reel", "2"]), "");
    assert.equal(gateFor("render", agreed(2), TAUGHT, ["--now", LABEL]), REEL_NOT_AGREED);
    assert.equal(gateFor("reel", agreed(2), TAUGHT, ["--now"]), REEL_NOT_AGREED);
    assert.equal(gateFor("reel", agreed(2), { teachingsOn: true, said: "other" }, ["--now", LABEL, "make", "2"]), REEL_NOT_AGREED);
  });
  it("does not narrow the other commands by their words", () => {
    assert.equal(gateFor("finish", session(), TAUGHT, [LABEL, "--yes"]), "");
    assert.equal(gateFor("name", session(), TAUGHT, [LABEL, "anything at all"]), "");
    assert.equal(gateFor("reel", finished, OFF, ["pick", "x", "1"]), "", "a record that is not a session is not narrowed");
    assert.equal(gateFor("reel", unanswered, TAUGHT, [LABEL, "make", "2"]), WAITING, "nor does a Reel words let an unanswered video through");
  });
});

describe("printWhy, what `show` may not print into the chat", () => {
  it("refuses a video waiting for its answer, and one left alone (in words that say so), in words that name no episode", () => {
    assert.equal(printWhy(unanswered), "Its words are not shown in the chat while it waits for its answer.");
    assert.equal(printWhy({ kind: null, answer: { state: "not for brimm-video" } }), "Its words are not shown in the chat: you said to leave this video.");
    assert.equal(printWhy({}), "Its words are not shown in the chat while it waits for its answer.");
  });
  it("refuses a session whose mark is not cleared, whatever this Mac's training gate says", () => {
    assert.equal(printWhy(session()), "A client or group session's words are not shown in the chat.");
    assert.equal(printWhy({ kind: "session" }), "A client or group session's words are not shown in the chat.");
    assert.equal(printWhy({ kind: "episode", session: { marked: AT, cleared: "no" } }), "A client or group session's words are not shown in the chat.");
  });
  it("lets every other record's words be shown: a cleared session, a finished video, a record from before the switch", () => {
    assert.equal(printWhy(session({ session: { marked: AT, cleared: { confirmed: "dialog" } } })), "");
    for (const kind of ["finished", "raw", "short video", "episode"]) assert.equal(printWhy({ kind }), "", kind);
  });
});

describe("gated, which records are named by their label", () => {
  it("is a video with no kind, waiting or left alone, and a session whose mark is not cleared, as the gate takes them", () => {
    for (const record of [unanswered, { kind: null, answer: { state: "not for brimm-video" } }, {}, session(), { kind: "session" }, { kind: "episode", session: { marked: AT, cleared: "no" } }]) {
      assert.equal(gated(record), true, JSON.stringify(record));
    }
  });
  it("is no other record, and nothing that is not a record", () => {
    for (const record of [finished, session({ session: { marked: AT, cleared: { confirmed: "dialog" } } }), { kind: "episode" }, { kind: "short video" }, null, undefined, "x", []]) {
      assert.equal(gated(record), false, JSON.stringify(record));
    }
  });
});

describe("the gate and an archived video (library window L4a)", () => {
  const archived = { at: AT };
  const left = { kind: null, answer: { state: "not for brimm-video" } };
  it("lets archive and unarchive run for every record", () => {
    for (const record of [unanswered, left, session(), finished, PLAN]) for (const over of [{}, { archived }]) for (const name of ["archive", "unarchive"]) assert.equal(gateFor(name, { ...record, ...over }, OFF), "", name);
    for (const name of ["archive", "unarchive"]) assert.equal(heldGateFor(name), "", "one held beside a session too");
  });
  it("refuses an archived video every command but its own list, in words that name nothing", () => {
    assert.deepEqual(ARCHIVED, ["archive", "unarchive", "which", "show", "reveal", "resolve"]);
    assert.equal(ARCHIVED_WHY, "This video is archived. Unarchive it first, in the library's Archived view.");
    for (const name of COMMAND_NAMES) assert.equal(gateFor(name, { ...finished, archived }, ON), UNSCOPED.includes(name) || ARCHIVED.includes(name) ? "" : ARCHIVED_WHY, name);
    // `reelkit` is refused with every word of it that names the video (reel-kit-commands.js episodeWords, all eleven), and never with those that name none
    // (REELKIT_UNSCOPED).
    for (const words of [...["start", "status", "folder", "note", "go", "revise", "resume", "render", "storyboard", "app", "wait"].map((word) => [word, "Talk"]), ["--now", "2026-10-20 Talk (Mac Studio)", "start"]]) assert.equal(gateFor("reelkit", { ...finished, archived }, ON, words), ARCHIVED_WHY, words.join(" "));
    for (const words of [["install", "/a"], ["--now", "install", "/a"], ["status"], ["style"]]) assert.equal(gateFor("reelkit", { ...finished, archived }, ON, words), "", words.join(" "));
    for (const record of [unanswered, left, session()]) for (const name of ["kind", "name", "finish", "app"]) assert.equal(gateFor(name, { ...record, archived }, ON), ARCHIVED_WHY, name);
  });
  it("still refuses an archived session what a session is refused, and lets `plan` say that a dropped plan was dropped", () => {
    assert.equal(gateFor("reveal", { ...session(), archived }, ON), NOT_FOR_SESSION);
    assert.equal(gateFor("plan", { ...PLAN, archived }, OFF), "");
    for (const name of ["name", "join", "app", "restyle"]) assert.equal(gateFor(name, { ...PLAN, archived }, OFF), ARCHIVED_WHY, name);
  });
});
