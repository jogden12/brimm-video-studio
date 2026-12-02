// Studio Check's upkeep check (health-upkeep.js): the upkeep agent's file is there, holds every key this build writes for it, and its
// job is loaded. Every look is a stand-in, so this runs on Linux too.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { UPKEEP_LABEL, upkeepAgentFile, upkeepCheck, upkeepExpected } from "../health-upkeep.js";

const app = "/Applications/BRIMM Video Studio.app";
const exe = "/Applications/BRIMM Video Studio.app/Contents/MacOS/BRIMM Video Studio";
const home = "/Users/studio-test";

/** The agent as install.sh writes it for `app`: the expected keys, and the four whose values are this Mac's own. */
const written = () => ({
  ...upkeepExpected(app),
  AssociatedBundleIdentifiers: ["com.thebrimm.video-studio"],
  EnvironmentVariables: { PATH: "/Applications/BRIMM Video Studio.app/Contents/Resources/node/bin:/usr/bin:/bin" },
  StandardOutPath: `${home}/Library/Logs/brimm-video-upkeep.log`,
  StandardErrorPath: `${home}/Library/Logs/brimm-video-upkeep.log`
});

describe("upkeep", () => {
  it("the upkeep check names its job, and wants the file this build writes", () => {
    assert.equal(UPKEEP_LABEL, "com.thebrimm.upkeep");
    assert.equal(upkeepAgentFile(home), "/Users/studio-test/Library/LaunchAgents/com.thebrimm.upkeep.plist");
    assert.deepEqual(upkeepExpected(app), {
      Label: "com.thebrimm.upkeep",
      ProgramArguments: [exe, "--upkeep"],
      StartInterval: 900,
      KeepAlive: { SuccessfulExit: false },
      ThrottleInterval: 30,
      LimitLoadToSessionType: "Aqua"
    });
  });

  it("ok, missing, program and not-loaded", () => {
    const file = upkeepAgentFile(home);
    const looked = [];
    const check = ({ exists = true, plist = written(), loaded = true } = {}) =>
      upkeepCheck({
        home,
        app,
        exists: (f) => (looked.push(["exists", f]), exists),
        read: (f) => (looked.push(["read", f]), plist),
        loaded: () => loaded
      });

    assert.equal(check(), "ok");
    assert.deepEqual(looked, [["exists", file], ["read", file]]);

    assert.equal(check({ exists: false }), "fail:missing");
    assert.equal(check({ plist: null }), "fail:program");
    assert.equal(check({ plist: { ...written(), ProgramArguments: [exe, "--agent"] } }), "fail:program");
    assert.equal(check({ plist: { ...written(), StartInterval: 3600 } }), "fail:program");
    assert.equal(check({ plist: { ...written(), ProgramArguments: ["/Users/studio-test/Old/BRIMM Video Studio.app/Contents/MacOS/BRIMM Video Studio", "--upkeep"] } }), "fail:program");
    assert.equal(check({ plist: { ...written(), KeepAlive: true } }), "fail:program");
    const { LimitLoadToSessionType, ...noSession } = written();
    assert.equal(check({ plist: noSession }), "fail:program");
    assert.equal(check({ loaded: false }), "fail:not-loaded");
    // A missing file is missing before anything else is asked; a wrong file is program before the job is asked.
    assert.equal(check({ exists: false, plist: null, loaded: false }), "fail:missing");
    assert.equal(check({ plist: null, loaded: false }), "fail:program");
  });
});
