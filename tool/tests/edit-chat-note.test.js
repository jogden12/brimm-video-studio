// edit.js notes a chat's last command (busy.js chat-used.json), so that an update waits until no chat has used BRIMM Video Studio
// for ten minutes. A command run outside a chat is not noted. A command refused while an update is under way is still a chat using
// Studio, and is noted all the same.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { editMain } from "../edit.js";
import { UPDATING, chatNoteFile, markUpdating } from "../busy.js";
import { setup } from "./episodes.js";

const NOW = Date.parse("2026-12-05T14:03:22.000Z");
const NOTED = '{"at":"2026-12-05T14:03:22.000Z"}\n';

/** `words` given to editMain on the made-up Mac `t` at NOW, with `env` its environment. */
async function on(t, words, env) {
  const said = [];
  const code = await editMain(words, { ...t.ctx.deps, env, now: () => NOW, say: (x) => said.push(x) });
  return { code, said };
}

describe("edit.js notes a chat's command", () => {
  it("a command a chat runs notes the time, and one run outside a chat does not", async () => {
    const t = setup();
    try {
      await on(t, ["episodes"], { ...process.env, CLAUDECODE: "1" });
      assert.equal(readFileSync(chatNoteFile(t.home), "utf8"), NOTED);
    } finally {
      t.done();
    }
    const u = setup();
    try {
      const env = { ...process.env };
      delete env.CLAUDECODE;
      await on(u, ["episodes"], env);
      assert.equal(existsSync(chatNoteFile(u.home)), false);
    } finally {
      u.done();
    }
  });

  it("a command refused while an update is under way still notes the chat", async () => {
    const t = setup();
    try {
      assert.equal(markUpdating({ home: t.home, now: NOW }), true);
      const r = await on(t, ["episodes"], { ...process.env, CLAUDECODE: "1" });
      assert.deepEqual([r.code, r.said], [1, [UPDATING]]);
      assert.equal(readFileSync(chatNoteFile(t.home), "utf8"), NOTED);
    } finally {
      t.done();
    }
  });
});
