// Whether a command runs under Claude Code, in a leaf of its own so that add.js and dropbox-word.js, each of which refuses under Claude, ask
// one rule. Moved here from add.js as it was (plan 2026-12-18-library-window-l3, Task 0). It imports only chain.js.
import { chainUp, claudeAbove, processTable, readProcesses } from "./chain.js";

/** Whether a command runs under Claude Code: `env`'s CLAUDECODE is "1", or a `claude` is above this process in its chain (chain.js), since a
    command can take CLAUDECODE out of its own environment, as loosened.js lockLoosened asks. `deps.ps` and `deps.pid` are a test's stand-ins
    for the process table and this process. */
export function underClaude(env, deps = {}) {
  if (env.CLAUDECODE === "1") return true;
  const table = (deps.ps || readProcesses)();
  return table !== null && claudeAbove(chainUp(processTable(table), deps.pid !== undefined ? deps.pid : process.pid)) !== null;
}
