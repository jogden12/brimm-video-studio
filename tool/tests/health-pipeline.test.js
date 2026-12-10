// Studio Check's pipeline check (health-pipeline.js): a short clip made on the spot and transcribed with the import's own
// arguments, under an import's lock. The programs are stand-ins that write what the real ones would, so this runs on Linux too.
import { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { idleWhy } from "../busy.js";
import { probeArgs, wordArgs } from "../cuts.js";
import { IDLE_TRIES, IDLE_WAIT_MS, PIPELINE_LIMITS, SAY_WORDS, clipArgs, runPipeline, sayArgs, toneArgs } from "../health-pipeline.js";
import { ffmpegArgs } from "../lib.js";
import { runsFolder } from "../settings.js";
import { SRT, probed } from "./fixtures.js";

const worlds = [];
afterEach(() => {
  while (worlds.length) worlds.pop().done();
});

/** The word after `flag` in a program's arguments. */
const after = (args, flag) => args[args.indexOf(flag) + 1];

/** A stand-in for the programs. `script` has exactly these keys, each optional:
    say: "silent" (SAY writes nothing), "throws" (run rejects), { code: n } or { outOfTime: true, code: 1 } (it writes nothing); tone, clip, probe, wav, whisper: { code: n } (that step ends with n and writes nothing),
    { outOfTime: true, code: 1 }, or "throws" (run rejects); srt: "empty" (WHISPER writes an empty .srt) or "none" (it writes none).
    The step is told by the call: SAY is "say"; FFMPEG with "sine=…" in its args is "tone", with "testsrc=…" "clip", else "wav";
    FFPROBE is "probe"; WHISPER is "whisper". */
const world = (script = {}) => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "brimm-health-pipeline-")));
  const home = join(dir, "home");
  const tmp = join(dir, "tmp");
  mkdirSync(tmp);
  const model = join(dir, "ggml-model.bin");
  writeFileSync(model, "model");
  const tools = { ffmpeg: "FFMPEG", ffprobe: "FFPROBE", whisper: "WHISPER", model };
  const calls = [];
  const waits = [];
  const seenDuring = {};
  const stepOf = (cmd, args) => {
    if (cmd === "SAY") return "say";
    if (cmd === "FFPROBE") return "probe";
    if (cmd === "WHISPER") return "whisper";
    if (args.some((a) => a.startsWith("sine="))) return "tone";
    if (args.some((a) => a.startsWith("testsrc="))) return "clip";
    return "wav";
  };
  const run = async (cmd, args, { limit }) => {
    calls.push({ cmd, args, limit });
    const step = stepOf(cmd, args);
    if (step === "say") {
      if (script.say === "throws") throw new Error("say could not be run.");
      if (typeof script.say === "object") return { ...script.say };
      if (script.say !== "silent") writeFileSync(args[1], "speech");
      return { code: 0 };
    }
    const told = script[step];
    if (told === "throws") throw new Error(`${cmd} could not be run.`);
    if (told) return { ...told };
    if (step === "probe") writeFileSync(after(args, "-o"), probed());
    else if (step === "whisper") {
      seenDuring.names = readdirSync(runsFolder(home));
      seenDuring.idle = idleWhy({ home, agentPid: 0, temp: tmp });
      if (script.srt !== "none") writeFileSync(`${after(args, "-of")}.srt`, script.srt === "empty" ? "" : SRT);
    } else writeFileSync(args.at(-1), step);
    return { code: 0 };
  };
  const given = { home, tools, run, idle: () => "", wait: async (ms) => { waits.push(ms); }, say: "SAY", tmp };
  const w = { dir, home, tmp, model, given, calls, waits, seenDuring, done: () => rmSync(dir, { recursive: true, force: true }) };
  worlds.push(w);
  return w;
};

describe("the pipeline check's words and limits", () => {
  it("are those the plan gives", () => {
    assert.deepEqual(PIPELINE_LIMITS, { say: 30000, clip: 60000, ffprobe: 30000, ffmpeg: 60000, whisper: 300000 });
    assert.equal(SAY_WORDS, "BRIMM Video Studio checks this Mac. One, two, three.");
    assert.deepEqual(sayArgs("/x/sound.aiff"), ["-o", "/x/sound.aiff", SAY_WORDS]);
    assert.deepEqual(toneArgs("/x/sound.wav"), ["-nostdin", "-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", "sine=frequency=440:sample_rate=16000:duration=3", "/x/sound.wav"]);
    assert.deepEqual(clipArgs("/x/sound.aiff", "/x/clip.mov"), ["-nostdin", "-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", "testsrc=size=320x240:rate=30:duration=4", "-i", "/x/sound.aiff", "-shortest", "-c:v", "mpeg4", "-c:a", "aac", "/x/clip.mov"]);
    assert.equal(IDLE_TRIES, 4);
    assert.equal(IDLE_WAIT_MS, 20000);
  });
});

describe("the pipeline check", () => {
  it("makes a clip and transcribes it with the word pass's arguments, as a finished video's transcript has them, each with its time limit", async () => {
    const w = world();
    assert.equal(await runPipeline(w.given), "ok");
    assert.deepEqual(w.calls.map((c) => c.cmd), ["SAY", "FFMPEG", "FFPROBE", "FFMPEG", "WHISPER"]);
    const dir = dirname(w.calls[1].args.at(-1));
    assert.deepEqual(w.calls[0].args, sayArgs(join(dir, "sound.aiff")));
    assert.deepEqual(w.calls[1].args, clipArgs(join(dir, "sound.aiff"), join(dir, "clip.mov")));
    assert.deepEqual(w.calls[2].args, probeArgs(join(dir, "clip.mov"), join(dir, "probe.json")));
    assert.deepEqual(w.calls[3].args, ffmpegArgs(join(dir, "clip.mov"), join(dir, "clip.wav")));
    // wordArgs as it is, and not the import's word pass (cuts.js importWordArgs), whose hint and greedy reading are for a recording.
    assert.deepEqual(w.calls[4].args, wordArgs({ model: w.model, wav: join(dir, "clip.wav"), outBase: join(dir, "clip") }));
    assert.deepEqual(w.calls.map((c) => c.limit), [30000, 60000, 30000, 60000, 300000]);
    assert.equal(basename(dir).startsWith("brimm-studio-check-"), true);
    assert.equal(existsSync(dir), false);
  });
  it("holds an import's lock in .runs while it works, so the Mac reads as busy, and lets it go", async () => {
    const w = world();
    await runPipeline(w.given);
    assert.match(w.seenDuring.names.join(" "), /^brimm-transcribe-[0-9a-f]{16}\.lock$/);
    assert.match(w.seenDuring.idle, /^An import is at work: it holds its lock/);
    assert.deepEqual(readdirSync(runsFolder(w.home)), []);
  });
  it("is skipped as busy, making and running nothing, when something is still at work after three waits", async () => {
    const w = world();
    assert.equal(await runPipeline({ ...w.given, idle: () => "The import is at work." }), "skipped:busy");
    assert.deepEqual(w.calls, []);
    assert.deepEqual(w.waits, [20000, 20000, 20000]);
  });
  it("waits for the import the installer just started, and runs once the Mac is idle", async () => {
    const w = world();
    const says = ["The import is at work.", "The import is at work.", ""];
    assert.equal(await runPipeline({ ...w.given, idle: () => says.shift() }), "ok");
    assert.deepEqual(w.waits, [20000, 20000]);
  });
  it("does not wait when the Mac is idle at once", async () => {
    const w = world();
    await runPipeline(w.given);
    assert.deepEqual(w.waits, []);
  });
  it("uses a tone when say makes no sound, and then needs only the transcript file, not words in it", async () => {
    const w = world({ say: "silent", srt: "empty" });
    assert.equal(await runPipeline(w.given), "ok");
    assert.ok(w.calls[1].args.includes("sine=frequency=440:sample_rate=16000:duration=3"));
    assert.deepEqual(w.calls.map((c) => c.cmd), ["SAY", "FFMPEG", "FFMPEG", "FFPROBE", "FFMPEG", "WHISPER"]);
  });
  it("finds no transcript when whisper ends well on the tone but writes no file", async () => assert.equal(await runPipeline(world({ say: "silent", srt: "none" }).given), "fail:no-transcript"));
  it("names ffmpeg when the tone cannot be made", async () => assert.equal(await runPipeline(world({ say: "silent", tone: { code: 1 } }).given), "fail:ffmpeg"));
  it("finds no transcript when speech gave an empty one", async () => assert.equal(await runPipeline(world({ srt: "empty" }).given), "fail:no-transcript"));
  it("names the program that failed", async () => {
    for (const [script, code] of [[{ clip: { code: 1 } }, "fail:ffmpeg"], [{ probe: { code: 1 } }, "fail:ffprobe"], [{ wav: { code: 1 } }, "fail:ffmpeg"], [{ whisper: { code: 3 } }, "fail:whisper"], [{ whisper: "throws" }, "fail:whisper"]])
      assert.equal(await runPipeline(world(script).given), code, JSON.stringify(script));
  });
  it("says timeout for a program out of time, and leaves no lock and no folder", async () => {
    const w = world({ whisper: { outOfTime: true, code: 1 } });
    assert.equal(await runPipeline(w.given), "fail:timeout");
    assert.deepEqual(readdirSync(runsFolder(w.home)), []);
    assert.deepEqual(readdirSync(w.tmp).filter((n) => n.startsWith("brimm-studio-check-")), []);
  });
  it("names ffprobe when it ends well but writes no probe", async () => assert.equal(await runPipeline(world({ probe: { code: 0 } }).given), "fail:ffprobe"));
  it("uses a tone when say cannot be run or ends badly", async () => {
    for (const say of ["throws", { code: 1 }]) {
      const w = world({ say, srt: "empty" });
      assert.equal(await runPipeline(w.given), "ok", JSON.stringify(say));
      assert.ok(w.calls[1].args.includes("sine=frequency=440:sample_rate=16000:duration=3"), JSON.stringify(say));
    }
  });
  it("says timeout when say runs out of time, makes no tone after it, and leaves no lock and no folder", async () => {
    const w = world({ say: { outOfTime: true, code: 1 } });
    assert.equal(await runPipeline(w.given), "fail:timeout");
    assert.deepEqual(w.calls.map((c) => c.cmd), ["SAY"]);
    assert.deepEqual(readdirSync(runsFolder(w.home)), []);
    assert.deepEqual(readdirSync(w.tmp), []);
  });
  it("says which program is missing before it makes anything", async () => {
    for (const [tools, code] of [[{ ffmpeg: "" }, "fail:ffmpeg"], [{ ffprobe: "" }, "fail:ffprobe"], [{ whisper: "" }, "fail:whisper"], [{ model: "/no/such/model.bin" }, "fail:model"]]) {
      const w = world();
      assert.equal(await runPipeline({ ...w.given, tools: { ...w.given.tools, ...tools } }), code);
      assert.deepEqual(w.calls, []);
    }
  });
  // A fault that is no program's has a code of its own, could-not-run, as the guard check has: no program is blamed for what was
  // not its doing, and no-transcript keeps its one meaning.
  it("blames no program when its temporary folder cannot be made, and takes no lock", async () => {
    const w = world();
    assert.equal(await runPipeline({ ...w.given, tmp: join(w.dir, "no-such-tmp") }), "fail:could-not-run");
    assert.deepEqual(w.calls, []);
    assert.equal(existsSync(runsFolder(w.home)), false);
  });
  it("blames no program when .runs cannot be made, and leaves no folder", async () => {
    const w = world();
    mkdirSync(w.home);
    writeFileSync(join(w.home, "BRIMM Video Work"), "a file where the folder should be");
    assert.equal(await runPipeline(w.given), "fail:could-not-run");
    assert.deepEqual(w.calls, []);
    assert.deepEqual(readdirSync(w.tmp), []);
  });
  it("blames no program when asking whether the Mac is idle throws, and makes nothing", async () => {
    const w = world();
    assert.equal(await runPipeline({ ...w.given, idle: () => { throw new Error("launchctl could not be asked."); } }), "fail:could-not-run");
    assert.deepEqual(w.calls, []);
    assert.deepEqual(readdirSync(w.tmp), []);
  });
});
