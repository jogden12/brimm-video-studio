// Studio Check's runHealth (health.js) with its own guard and pipeline wiring left in place: the guard put to this copy's guard.sh
// with its own node, and the pipeline given the programs findPrograms finds from the app's tools folder and the real home. Only the
// pipeline's run itself is a stand-in, which keeps what it is given and answers "ok", so the test pins which programs and model the
// shipped wiring chooses, and that nothing of the session's environment (PATH, BRIMM_WHISPER_MODEL) reaches the choice. No ffmpeg,
// whisper, say or launchctl is run. Every other program is a stand-in (health-world.js). The guard runs /bin/sh, as
// health-guard.test.js does, so this runs on Linux too.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, mkdirSync, realpathSync, writeFileSync } from "node:fs";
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

describe("runHealth with its own guard and pipeline wiring", () => {
  it("gives the pipeline the app's own ffmpeg, ffprobe and whisper-cli with the model in the real home, whatever the session's PATH and BRIMM_WHISPER_MODEL say", { timeout: 120000 }, async () => {
    const w = healthWorld();
    const saved = { PATH: process.env.PATH, BRIMM_WHISPER_MODEL: process.env.BRIMM_WHISPER_MODEL };
    try {
      writeStudio(w.home, { checkout: w.checkout, node: w.node });
      writeSetUp(w.home, WHOLE);
      // The app's tools, as runHealth takes them: by their real path. None of them is run.
      const tools = realpathSync(w.tools);
      for (const name of ["ffmpeg", "ffprobe", "whisper-cli", "claude"]) stand(join(tools, name), "exit 0\n");
      const model = join(w.home, "Library", "Application Support", "BRIMM Transcribe", "ggml-large-v3-turbo.bin");
      mkdirSync(dirname(model), { recursive: true });
      writeFileSync(model, "model");
      // What the session's environment offers instead: decoy programs on its PATH and a decoy model.
      const decoy = join(w.dir, "decoy");
      for (const name of ["ffmpeg", "ffprobe", "whisper-cli", "claude"]) stand(join(decoy, name), "exit 0\n");
      const decoyModel = join(decoy, "decoy-model.bin");
      writeFileSync(decoyModel, "decoy");
      process.env.PATH = `${decoy}:${saved.PATH ?? ""}`;
      process.env.BRIMM_WHISPER_MODEL = decoyModel;
      const given = [];
      const { guard, pipeline, ...rest } = w.deps;
      const deps = {
        ...rest,
        env: { HOME: w.home, PATH: decoy, BRIMM_WHISPER_MODEL: decoyModel },
        runPipeline: async (args) => {
          given.push(args);
          return "ok";
        }
      };

      const status = await runHealth({ home: w.home, app: w.app, build: buildOf(w.checkout), tools: w.tools, deps });

      assert.equal(given.length, 1, "the pipeline's run was never given its programs");
      const [{ home, tools: programs }] = given;
      assert.equal(home, w.home);
      // Swift is this Mac's own (/usr/bin/swift with Xcode's tools) or none, whatever the session's PATH says.
      assert.ok(["", "/usr/bin/swift"].includes(programs.swift), programs.swift);
      assert.deepEqual(programs, {
        ffmpeg: join(tools, "ffmpeg"),
        whisper: join(tools, "whisper-cli"),
        model,
        missing: [],
        ffprobe: join(tools, "ffprobe"),
        swift: programs.swift,
        claude: join(tools, "claude"),
        bin: tools
      });
      assert.equal(status.checks.pipeline, "ok");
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
