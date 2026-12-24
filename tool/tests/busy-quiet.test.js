// busy.js says when the Mac is quiet: nothing is at work, and no chat has used BRIMM Video Studio in the last ten minutes. A chat's
// last command is noted in chat-used.json, beside settings.json. Nothing of this machine is asked: every quietWhy call names no
// background job, no live process and a temp folder of the made-up home's own.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { CHAT_ANSWERING, CHAT_QUIET_MS, CHAT_RECENT, CHAT_UNTOLD, chatNoteFile, noteChat, quietWhy } from "../busy.js";
import { writeChatRun } from "../chat-run.js";
import { macLock } from "../reel-kit-worker.js";
import { lockFile } from "../run.js";
import { runsFolder, settingsFile } from "../settings.js";
import { workCopyLockOf } from "../workcopy.js";

const NOW = Date.parse("2026-12-05T14:03:22.000Z");

/** Run `body` with a home of its own, removed after. */
function withHome(body) {
  const home = mkdtempSync(join(tmpdir(), "busy-quiet-"));
  try {
    return body(home);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
}

/** A temp folder of the made-up Mac's own, inside its home. */
const tempOf = (home) => join(home, "its temp folder");

/** quietWhy on the made-up Mac whose home is `home`, at NOW, asking nothing of this machine. */
const quietOn = (home, options = {}) => quietWhy({ home, agentPid: null, alive: () => false, temp: tempOf(home), now: NOW, ...options });

describe("quiet", () => {
  it("names its note and its ten minutes", () => {
    assert.equal(CHAT_QUIET_MS, 600000);
    withHome((home) => assert.equal(chatNoteFile(home), join(dirname(settingsFile(home)), "chat-used.json")));
    assert.equal(CHAT_RECENT, "A chat used BRIMM Video Studio in the last ten minutes.");
    assert.equal(CHAT_UNTOLD, "Whether a chat is using BRIMM Video Studio could not be told.");
  });

  it("a chat's note holds one time and nothing else", () => {
    withHome((home) => {
      assert.equal(noteChat({ home, now: NOW }), true);
      assert.equal(readFileSync(chatNoteFile(home), "utf8"), '{"at":"2026-12-05T14:03:22.000Z"}\n');
      // Its temp file was renamed into place: nothing else is left in the support folder.
      assert.deepEqual(readdirSync(dirname(chatNoteFile(home))), ["chat-used.json"]);
    });
  });

  it("quiet is idle and no chat for ten minutes, and a note that cannot be read is not quiet for ten minutes from its file's time", () => {
    withHome((home) => {
      assert.equal(quietOn(home), "");
      assert.equal(noteChat({ home, now: NOW - 599999 }), true);
      assert.equal(quietOn(home), CHAT_RECENT);
      assert.equal(noteChat({ home, now: NOW - 600000 }), true);
      assert.equal(quietOn(home), "");
      // A clock put back: a note from more than ten minutes ahead is not a chat at work.
      assert.equal(noteChat({ home, now: NOW + 600001 }), true);
      assert.equal(quietOn(home), "");
      // A note that can't be read is judged by its file's own time (shown-note-stuck): not quiet within ten minutes of it, as a note
      // that can be read, and nothing once it is older, or when it was written before the Mac last started.
      const booted = { bootedAt: () => NOW - 86400000 };
      const fileAt = (ms) => utimesSync(chatNoteFile(home), new Date(ms), new Date(ms));
      writeFileSync(chatNoteFile(home), "{");
      fileAt(NOW - 599999);
      assert.equal(quietOn(home, booted), CHAT_UNTOLD);
      fileAt(NOW - 600000);
      assert.equal(quietOn(home, booted), "");
      writeFileSync(chatNoteFile(home), '{"at":"soon"}\n');
      fileAt(NOW - 60000);
      assert.equal(quietOn(home, booted), CHAT_UNTOLD);
      assert.equal(quietOn(home, { bootedAt: () => NOW - 30000 }), "");
      rmSync(chatNoteFile(home));
      mkdirSync(chatNoteFile(home));
      fileAt(NOW);
      assert.equal(quietOn(home, booted), CHAT_UNTOLD);
    });
  });

  it("what is at work comes first", () => {
    withHome((home) => {
      const file = lockFile("/Volumes/Work/Drop", runsFolder(home));
      mkdirSync(runsFolder(home), { recursive: true });
      writeFileSync(file, "4321");
      utimesSync(file, new Date(NOW), new Date(NOW));
      assert.equal(noteChat({ home, now: NOW }), true);
      assert.equal(quietOn(home, { alive: () => true }), "An import is at work: it holds its lock (process 4321).");
    });
  });

  it("a working copy being made, or a Reel Kit job, is not quiet long after the chat's last command (Phase 3 review, finding 1)", () => {
    // The chat that started them has been gone for more than ten minutes, and each holds only a lock of its own.
    const held = (file) => {
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, JSON.stringify({ pid: 4242, command: "workcopy", nonce: "n" }));
    };
    withHome((home) => {
      assert.equal(noteChat({ home, now: NOW - CHAT_QUIET_MS - 1 }), true);
      held(workCopyLockOf(home, "2026-11-09 a video Mac Studio"));
      assert.equal(quietOn(home, { alive: (pid) => pid === 4242 }), "A video is being copied for HyperFrames (process 4242).");
      assert.equal(quietOn(home), "");
    });
    withHome((home) => {
      assert.equal(noteChat({ home, now: NOW - CHAT_QUIET_MS - 1 }), true);
      held(macLock(home));
      assert.equal(quietOn(home, { alive: (pid) => pid === 4242 }), "A Reel Kit edit is at work (process 4242).");
      assert.equal(quietOn(home), "");
    });
  });

  it("a Reel Kit storyboard page that is up is not quiet, by its own record, read as the page's close reads it (seam-7)", async () => {
    // Jason's call: an open storyboard page means the Mac is not quiet, so no update begins while she reads one. Her local page runs
    // until her go, a revise or the next page closes it, however long after the chat's last command.
    const { PAGE_OPEN, PAGE_UNTOLD, localPageFile } = await import("../busy.js");
    assert.equal(PAGE_OPEN, "A Reel Kit storyboard page is open on this Mac.");
    assert.equal(PAGE_UNTOLD, "Whether a Reel Kit storyboard page is open on this Mac could not be told.");
    withHome((home) => {
      assert.equal(localPageFile(home), join(home, "Library", "Application Support", "BRIMM Video", "storyboard-local.json"));
      const PID = 4242;
      const START = "Sat Dec  5 13:50:00 2026";
      // The record's process, alive and started when the record says; the Mac last started a day before the record was written.
      const page = { alive: (pid) => pid === PID, startOf: (pid) => (pid === PID ? START : null), bootedAt: () => Date.now() - 86400000 };
      assert.equal(quietOn(home, page), "", "no record: no page");
      mkdirSync(dirname(localPageFile(home)), { recursive: true });
      const record = (text) => writeFileSync(localPageFile(home), text);
      record(`${JSON.stringify({ pid: PID, start: START, dir: "/its edit", at: new Date(NOW).toISOString() })}\n`);
      assert.equal(quietOn(home, page), PAGE_OPEN);
      // What is at work still comes first; a chat's note comes after.
      assert.equal(noteChat({ home, now: NOW }), true);
      assert.equal(quietOn(home, page), PAGE_OPEN);
      rmSync(chatNoteFile(home));
      // Its process gone, or its number another process's now: no page.
      assert.equal(quietOn(home, { ...page, alive: () => false }), "");
      assert.equal(quietOn(home, { ...page, startOf: () => "Sat Dec  5 14:00:00 2026" }), "");
      // Its start can't be read now: whether it is up can't be told, which is not quiet.
      assert.equal(quietOn(home, { ...page, startOf: () => null }), PAGE_UNTOLD);
      // A record that can't be read, or holds no start: not quiet when written since the Mac last started, and none when written
      // before (a power cut's leftover: no page started then can be up now).
      for (const text of ["{", `${JSON.stringify({ pid: PID, dir: "/its edit" })}\n`]) {
        record(text);
        assert.equal(quietOn(home, page), PAGE_UNTOLD, text);
        assert.equal(quietOn(home, { ...page, bootedAt: () => Date.now() + 60000 }), "", text);
      }
    });
  });

  it("a storyboard shown in the last hour is not quiet, and each showing starts the hour again (seam-7)", async () => {
    // The coordinating session's call on Jason's behalf (2 Dec), his to change: Studio can't see the side-panel page, and a long read
    // with comments can pass half an hour, so `reelkit storyboard` holds the Mac for an hour from its last showing.
    const { SHOWN_QUIET_MS, SHOWN_RECENT, SHOWN_UNTOLD, noteShown, shownNoteFile } = await import("../busy.js");
    assert.equal(SHOWN_QUIET_MS, 3600000);
    assert.equal(SHOWN_RECENT, "A Reel Kit storyboard was shown on this Mac in the last hour.");
    assert.equal(SHOWN_UNTOLD, "Whether a Reel Kit storyboard was shown on this Mac in the last hour could not be told.");
    withHome((home) => {
      assert.equal(shownNoteFile(home), join(dirname(settingsFile(home)), "storyboard-shown.json"));
      assert.equal(quietOn(home), "");
      assert.equal(noteShown({ home, now: NOW - 3599999 }), true);
      assert.equal(readFileSync(shownNoteFile(home), "utf8"), `{"at":"${new Date(NOW - 3599999).toISOString()}"}\n`);
      assert.deepEqual(readdirSync(dirname(shownNoteFile(home))), ["storyboard-shown.json"]);
      assert.equal(quietOn(home), SHOWN_RECENT);
      assert.equal(noteShown({ home, now: NOW - 3600000 }), true);
      assert.equal(quietOn(home), "");
      // Shown again: the hour starts again.
      assert.equal(noteShown({ home, now: NOW - 60000 }), true);
      assert.equal(quietOn(home), SHOWN_RECENT);
      // A clock put back: a showing from more than an hour ahead holds nothing.
      assert.equal(noteShown({ home, now: NOW + 3600001 }), true);
      assert.equal(quietOn(home), "");
      // The chat's ten minutes still hold on top of it: whichever ends later wins.
      assert.equal(noteShown({ home, now: NOW - 3600000 }), true);
      assert.equal(noteChat({ home, now: NOW - 60000 }), true);
      assert.equal(quietOn(home), CHAT_RECENT);
      assert.equal(noteShown({ home, now: NOW - 1000 }), true);
      assert.equal(noteChat({ home, now: NOW - 600000 }), true);
      assert.equal(quietOn(home), SHOWN_RECENT);
      rmSync(chatNoteFile(home));
      // A note that can't be read (cut short or left empty by a power cut, or not a note) is judged by its file's own time
      // (shown-note-stuck): not quiet within the hour of it, as a note that can be read, and nothing once it is older, or when it was
      // written before the Mac last started (bootedAt, as localPageNow judges a record it can't read). When that start can't be read,
      // the hour alone is the rule.
      const booted = { bootedAt: () => NOW - 86400000 };
      const fileAt = (ms) => utimesSync(shownNoteFile(home), new Date(ms), new Date(ms));
      for (const text of ["{", '{"at":"never"}', "[]", ""]) {
        writeFileSync(shownNoteFile(home), text);
        fileAt(NOW - 3599999);
        assert.equal(quietOn(home, booted), SHOWN_UNTOLD, text);
        fileAt(NOW - 3600000);
        assert.equal(quietOn(home, booted), "", text);
        fileAt(NOW + 3600001);
        assert.equal(quietOn(home, booted), "", text);
        fileAt(NOW - 60000);
        assert.equal(quietOn(home, booted), SHOWN_UNTOLD, text);
        assert.equal(quietOn(home, { bootedAt: () => NOW - 30000 }), "", text);
        assert.equal(quietOn(home, { bootedAt: () => null }), SHOWN_UNTOLD, text);
        const unreadable = () => {
          throw new Error("kern.boottime could not be read");
        };
        assert.equal(quietOn(home, { bootedAt: unreadable }), SHOWN_UNTOLD, text);
      }
      // What is at work comes first.
      assert.equal(noteShown({ home, now: NOW }), true);
      const file = lockFile("/Volumes/Work/Drop", runsFolder(home));
      mkdirSync(runsFolder(home), { recursive: true });
      writeFileSync(file, "4321");
      utimesSync(file, new Date(NOW), new Date(NOW));
      assert.equal(quietOn(home, { alive: () => true }), "An import is at work: it holds its lock (process 4321).");
    });
  });

  it("a note that cannot be written gives false and throws nothing", async () => {
    const { noteShown } = await import("../busy.js");
    withHome((home) => {
      const support = dirname(settingsFile(home));
      mkdirSync(dirname(support), { recursive: true });
      writeFileSync(support, "a file where the support folder would be");
      assert.equal(noteChat({ home, now: NOW }), false);
      assert.equal(noteShown({ home, now: NOW }), false);
    });
  });
});

describe("quiet and her chat in the app", () => {
  it("is not quiet while a reply is under way, and is while the chat only stands open", () => {
    const host = { pid: 4321, start: "Mon Oct 26 09:00:00 2026" };
    const on = (answering) =>
      withHome((home) => {
        writeChatRun(home, { version: 1, host, claude: host, chat: "made-up", folder: "/nowhere", answering });
        return quietOn(home, { alive: (pid) => pid === host.pid, startOf: () => host.start });
      });
    assert.equal(on(true), CHAT_ANSWERING);
    assert.equal(on(false), "");
  });
});
