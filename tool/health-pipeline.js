// Studio Check's pipeline check: a four-second clip made on the spot, with speech from `say` or, when that makes no sound, a tone,
// then probed, its sound taken out and transcribed with the word pass's arguments (cuts.js wordArgs, lib.js; the import's own
// word pass adds a hint and a greedy reading to them) and the import's own way of running a program (run.js). While it works it
// holds an import's lock in the runs folder, so the Mac reads as busy and no update or repair lands in the middle of it.
// Everything it makes is in a temporary folder of its own, taken away afterwards with the lock.
// Its answer is a code only: "ok", "fail:<code>" or "skipped:busy". It never rejects.
import { existsSync, mkdirSync, mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { idleWhy } from "./busy.js";
import { probeArgs, wordArgs } from "./cuts.js";
import { ffmpegArgs } from "./lib.js";
import { isRunning, lockFile, runProgram, takeLock } from "./run.js";
import { runsFolder } from "./settings.js";

/** How long each step may run, in milliseconds. The tone and the clip share the clip's limit. */
export const PIPELINE_LIMITS = { say: 30000, clip: 60000, ffprobe: 30000, ffmpeg: 60000, whisper: 300000 };

/** What `say` speaks into the clip. */
export const SAY_WORDS = "BRIMM Video Studio checks this Mac. One, two, three.";

/** Have `say` write its words to a sound file. */
export const sayArgs = (out) => ["-o", out, SAY_WORDS];

/** Have ffmpeg make three seconds of a tone, for a Mac whose `say` made no sound. */
export const toneArgs = (out) => ["-nostdin", "-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", "sine=frequency=440:sample_rate=16000:duration=3", out];

/** Have ffmpeg make a clip of a test picture with the sound under it, as long as the sound. */
export const clipArgs = (sound, clip) => ["-nostdin", "-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", "testsrc=size=320x240:rate=30:duration=4", "-i", sound, "-shortest", "-c:v", "mpeg4", "-c:a", "aac", clip];

/** How many times the check asks whether the Mac is idle, and how long it waits between two asks. */
export const IDLE_TRIES = 4;
export const IDLE_WAIT_MS = 20000;

/** Is the file there and not empty? */
const filled = (file) => {
  try {
    return statSync(file).size > 0;
  } catch (e) {
    return false;
  }
};

/** A step that did not end well, carrying its code. */
class Failed extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}

/** Run the pipeline check. Resolves "ok", "fail:<code>" or "skipped:busy", and never rejects. `tools` is what findPrograms of
    unedited.js gives: { ffmpeg, ffprobe, whisper, model }. */
export async function runPipeline({ home, tools, run = runProgram, idle = () => idleWhy({ home }), wait = (ms) => new Promise((r) => setTimeout(r, ms)), say = "/usr/bin/say", tmp = tmpdir(), exists = existsSync, alive = isRunning }) {
  try {
    // The installer has just kicked the import's agent at a finish: it is given up to a minute to settle.
    let why = idle();
    for (let tries = 1; why !== "" && tries < IDLE_TRIES; tries++) {
      await wait(IDLE_WAIT_MS);
      why = idle();
    }
    if (why !== "") return "skipped:busy";

    if (!tools?.ffmpeg) return "fail:ffmpeg";
    if (!tools.ffprobe) return "fail:ffprobe";
    if (!tools.whisper) return "fail:whisper";
    if (!exists(tools.model)) return "fail:model";

    const dir = mkdtempSync(join(tmp, "brimm-studio-check-"));
    let lock = "";
    try {
      mkdirSync(runsFolder(home), { recursive: true });
      const mine = lockFile(dir, runsFolder(home));
      if (takeLock(mine, alive) !== "") return "skipped:busy";
      lock = mine;

      // A step's answer: out of time is a timeout, any other end but 0, or a throw, is the step's own code.
      const step = async (code, cmd, args, limit) => {
        let answer;
        try {
          answer = await run(cmd, args, { limit });
        } catch (e) {
          throw new Failed(code);
        }
        if (answer?.outOfTime) throw new Failed("timeout");
        if (answer?.code !== 0) throw new Failed(code);
      };

      // `say` failing is not a failure: the tone is made instead. Only its running out of time is.
      let sound = join(dir, "sound.aiff");
      let answer = null;
      try {
        answer = await run(say, sayArgs(sound), { limit: PIPELINE_LIMITS.say });
      } catch (e) {
        answer = null;
      }
      if (answer?.outOfTime) return "fail:timeout";
      const speech = filled(sound);
      if (!speech) {
        sound = join(dir, "sound.wav");
        await step("ffmpeg", tools.ffmpeg, toneArgs(sound), PIPELINE_LIMITS.clip);
      }

      const clip = join(dir, "clip.mov");
      await step("ffmpeg", tools.ffmpeg, clipArgs(sound, clip), PIPELINE_LIMITS.clip);
      const probe = join(dir, "probe.json");
      await step("ffprobe", tools.ffprobe, probeArgs(clip, probe), PIPELINE_LIMITS.ffprobe);
      if (!filled(probe)) return "fail:ffprobe";
      const wav = join(dir, "clip.wav");
      await step("ffmpeg", tools.ffmpeg, ffmpegArgs(clip, wav), PIPELINE_LIMITS.ffmpeg);
      await step("whisper", tools.whisper, wordArgs({ model: tools.model, wav, outBase: join(dir, "clip") }), PIPELINE_LIMITS.whisper);

      // A tone has no words, so its transcript may be empty; speech must give some.
      const srt = join(dir, "clip.srt");
      return (speech ? filled(srt) : existsSync(srt)) ? "ok" : "fail:no-transcript";
    } catch (e) {
      if (e instanceof Failed) return `fail:${e.code}`;
      throw e;
    } finally {
      if (lock) rmSync(lock, { force: true });
      rmSync(dir, { recursive: true, force: true });
    }
  } catch (e) {
    // Anything unforeseen (its temporary folder or .runs cannot be made, the idle check throws, a fault in this code) is a failure,
    // never a rejection. It is could-not-run, the guard check's word for the same thing, and never a program's failure, which would
    // send whoever reads the status file after a program that did nothing wrong.
    return "fail:could-not-run";
  }
}
