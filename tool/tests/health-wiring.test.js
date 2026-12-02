// Studio Check's runHealth (health.js) with its own guard and pipeline wiring left in place: the guard put to this copy's guard.sh
// with its own node, and the pipeline given the programs findPrograms finds from the app's tools folder and the real home. The tools
// folder's ffmpeg, ffprobe and whisper-cli are stand-ins that write "name args" into a ran file, and the model is a stand-in under
// the made-up home, so the test pins which programs the shipped wiring runs, and that nothing of the session's environment (PATH,
// BRIMM_WHISPER_MODEL) reaches the choice. Every other program is a stand-in (health-world.js).
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { buildOf } from "../build.js";
import { runHealth } from "../health.js";
import { writeSetUp } from "../set-up.js";
import { writeStudio } from "../studio.js";
import { WHOLE } from "./app-copy.js";
import { healthWorld } from "./health-world.js";

/** A program that may be run, at `file`, running `script` in sh. */
const stand = (file, script) => {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `#!/bin/sh\n${script}`);
  chmodSync(file, 0o755);
};

// The pipeline runs macOS's own `say` by its whole path (/usr/bin/say), which is a Mac's alone.
const notMac = process.platform !== "darwin" && "the pipeline runs macOS's own /usr/bin/say, which only a Mac has";

describe("runHealth with its own guard and pipeline wiring", () => {
  it("runs the app's own ffmpeg, ffprobe and whisper-cli with the model in the real home, whatever the session's PATH and BRIMM_WHISPER_MODEL say", { skip: notMac, timeout: 180000 }, async () => {
    const w = healthWorld();
    const saved = { PATH: process.env.PATH, BRIMM_WHISPER_MODEL: process.env.BRIMM_WHISPER_MODEL };
    try {
      writeStudio(w.home, { checkout: w.checkout, node: w.node });
      writeSetUp(w.home, WHOLE);
      const ran = join(w.dir, "ran-programs");
      // The app's tools: each says its name and arguments; ffprobe writes the file after -o, whisper-cli a transcript beside -of.
      stand(join(w.tools, "ffmpeg"), `echo "ffmpeg $*" >> "${ran}"\n`);
      stand(join(w.tools, "ffprobe"), `echo "ffprobe $*" >> "${ran}"\nwhile [ $# -gt 0 ]; do [ "$1" = "-o" ] && echo '{}' > "$2"; shift; done\n`);
      stand(join(w.tools, "whisper-cli"), `echo "whisper-cli $*" >> "${ran}"\nwhile [ $# -gt 0 ]; do [ "$1" = "-of" ] && printf '1\\n00:00:00,000 --> 00:00:01,000\\nOne\\n' > "$2.srt"; shift; done\n`);
      const model = join(w.home, "Library", "Application Support", "BRIMM Transcribe", "ggml-large-v3-turbo.bin");
      mkdirSync(dirname(model), { recursive: true });
      writeFileSync(model, "model");
      // What the session's environment offers instead: decoy programs on its PATH and a decoy model.
      const decoy = join(w.dir, "decoy");
      for (const name of ["ffmpeg", "ffprobe", "whisper-cli"]) stand(join(decoy, name), `echo "decoy ${name} $*" >> "${ran}"\n`);
      const decoyModel = join(decoy, "decoy-model.bin");
      writeFileSync(decoyModel, "decoy");
      process.env.PATH = `${decoy}:${saved.PATH ?? ""}`;
      process.env.BRIMM_WHISPER_MODEL = decoyModel;
      const { guard, pipeline, ...rest } = w.deps;
      const deps = { ...rest, env: { HOME: w.home, PATH: decoy, BRIMM_WHISPER_MODEL: decoyModel } };

      const status = await runHealth({ home: w.home, app: w.app, build: buildOf(w.checkout), tools: w.tools, deps });

      const lines = existsSync(ran) ? readFileSync(ran, "utf8").trim().split("\n") : [];
      assert.equal(status.checks.pipeline, "ok", lines.join("\n"));
      assert.deepEqual([...new Set(lines.map((line) => line.split(" ")[0]))].sort(), ["ffmpeg", "ffprobe", "whisper-cli"]);
      assert.equal(lines.some((line) => line.startsWith("decoy") || line.includes(decoyModel)), false);
      const whisper = lines.filter((line) => line.startsWith("whisper-cli "));
      assert.equal(whisper.length, 1);
      assert.ok(whisper[0].startsWith(`whisper-cli -m ${model} `), whisper[0]);
      assert.equal(status.checks.guard, "ok");
    } finally {
      if (saved.PATH === undefined) delete process.env.PATH;
      else process.env.PATH = saved.PATH;
      if (saved.BRIMM_WHISPER_MODEL === undefined) delete process.env.BRIMM_WHISPER_MODEL;
      else process.env.BRIMM_WHISPER_MODEL = saved.BRIMM_WHISPER_MODEL;
      w.done();
    }
  });
});
