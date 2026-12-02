// Studio Check's upkeep check (design 5): whether the upkeep agent's file is there, holds every key this build of the app writes for
// it, and its job is loaded. The looks themselves (whether the file is there, the file as an object, whether the job is loaded) are
// given by health.js, so that every decision is here and runs on Linux. This file imports only node's own modules.
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";

/** The upkeep agent's label. */
export const UPKEEP_LABEL = "com.thebrimm.upkeep";

/** The upkeep agent's file, in the LaunchAgents folder of `home` (the real home, as the import's agent's is). */
export const upkeepAgentFile = (home) => join(home, "Library", "LaunchAgents", `${UPKEEP_LABEL}.plist`);

/** The keys of the upkeep agent whose values this build decides, for the copy at `app`: its program with --upkeep every fifteen
    minutes, again 30 seconds after a run that did not end with 0, and only in the log-in session. The other keys (the bundle's id, the
    PATH and the log) are this Mac's own and are not compared. */
export const upkeepExpected = (app) => ({
  Label: UPKEEP_LABEL,
  ProgramArguments: [join(app, "Contents", "MacOS", "BRIMM Video Studio"), "--upkeep"],
  StartInterval: 900,
  KeepAlive: { SuccessfulExit: false },
  ThrottleInterval: 30,
  LimitLoadToSessionType: "Aqua"
});

/** Whether the upkeep agent is right: "fail:missing" when its file is not there, "fail:program" when the file will not read (`read`
    gives null) or any key of upkeepExpected(app) differs, "fail:not-loaded" when the job is not loaded, else "ok". `exists(file)` and
    `loaded()` give a boolean; `read(file)` gives the file as an object, or null. */
export function upkeepCheck({ home, app, exists, read, loaded }) {
  const file = upkeepAgentFile(home);
  if (!exists(file)) return "fail:missing";
  const agent = read(file);
  if (agent === null || typeof agent !== "object" || Array.isArray(agent)) return "fail:program";
  for (const [key, value] of Object.entries(upkeepExpected(app))) {
    if (!isDeepStrictEqual(agent[key], value)) return "fail:program";
  }
  return loaded() ? "ok" : "fail:not-loaded";
}
