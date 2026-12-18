// A stand-in for `node add.js`, for the tests of AddClient.swift (library window plan L2, Task 13): no test of the client runs the
// real add.js. It reads the request, the first line of its stdin, and prints one progress line for each of its files, then writes
// one line holding ZZCLIENTZZ to stderr, which the client must drain and never show. It then waits, and at the end of its stdin
// prints the done line of a stopped run and ends 0. It has no SIGTERM handler, so a SIGTERM ends it by the signal.
// With --deaf it never reads its stdin: it prints one progress line and waits until a signal ends it, so a request bigger than a
// pipe's buffer can never be written whole. If no signal comes in 30 seconds it ends 1 by itself, so a client that hangs leaves
// no stand-in behind.

if (process.argv.includes("--deaf")) {
  process.stdout.write(`${JSON.stringify({ event: "progress", index: 0, done: 0, total: 0, words: "Adding · 0 of 0 MB" })}\n`);
  setTimeout(() => process.exit(1), 30000);
} else {
  listen();
}

function listen() {
  let waiting = "";
  let asked = false;

  process.stdin.setEncoding("utf8");
  process.stdin.on("data", (chunk) => {
    if (asked) return;
    waiting += chunk;
    const end = waiting.indexOf("\n");
    if (end < 0) return;
    asked = true;
    let files = [];
    try {
      files = JSON.parse(waiting.slice(0, end)).files ?? [];
    } catch {
      files = [];
    }
    files.forEach((_, index) => {
      process.stdout.write(`${JSON.stringify({ event: "progress", index, done: 0, total: 0, words: "Adding · 0 of 0 MB" })}\n`);
    });
    process.stderr.write("add-echo: ZZCLIENTZZ is a name the client must never show\n");
  });
  process.stdin.on("end", () => {
    process.stdout.write(`${JSON.stringify({ event: "done", added: 0, failed: 0, stopped: true })}\n`);
    process.exitCode = 0;
  });
}
