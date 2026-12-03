// The words a person reads never name node, Terminal, an engine, Sparkle or a path (review2's word rule), as take-over-begin.test.js
// pins for TAKE_OVER_SAY: here for the tables release 2 added that a status or a chat says (QUIET_WHY, INSTALL_SAY, SHARED_WHY,
// REFRESH_WHY and CUTOUT_WHY), and for the sentences the pasted line's script, get-studio.sh, prints, taken from its text.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { CUTOUT_WHY, QUIET_WHY, REFRESH_WHY } from "../reel-kit-install.js";
import { INSTALL_SAY } from "../reel-kit-commands.js";

/** The words a person must not read, as take-over-begin.test.js has them. */
const NOT_SAID = /\bnode\b|Terminal|engine|Sparkle|\//;

const source = (relative) => readFileSync(fileURLToPath(new URL(relative, import.meta.url)), "utf8");

/** Sample values a sentence that takes them is said with: a version (or none), parts done of a total (before the first part, part way,
    and with none known), a step, and the version in use beside another. */
const SAMPLES = [
  ["1.2.0", 0, 0],
  ["1.2.0", 0, 11],
  ["1.2.0", 5, 12],
  ["", 4, 11],
  ["1.2.0", "Reel Kit's Python"],
  ["1.3.0", "1.2.0"]
];

/** Every sentence of a table: its plain lines, and each of its functions said with every sample. */
function sentencesOf(table) {
  const out = [];
  for (const [key, value] of Object.entries(table)) {
    if (typeof value === "function") for (const args of SAMPLES) out.push([`${key}(${args.join(", ")})`, value(...args)]);
    else out.push([key, value]);
  }
  return out;
}

/** SHARED_WHY's lines, from reel-kit-install.js's text: it is not exported (kitInHand gives each as a refused zip's why). */
function sharedWhy() {
  const block = source("../reel-kit-install.js").match(/const SHARED_WHY = Object\.freeze\(\{([\s\S]*?)\n\}\);/);
  assert.ok(block, "SHARED_WHY is in reel-kit-install.js");
  return [...block[1].matchAll(/^\s*(\w+): "((?:[^"\\]|\\.)*)"/gm)].map(([, key, text]) => [key, text]);
}

/** A double-quoted, single-quoted or $'…' word of zsh, with its quotes. */
const QUOTED = /\$?"((?:[^"\\]|\\.)*)"|\$?'([^']*)'/g;

/** Takes the variables out of a line of zsh: ${…} (nested quotes and all), then $name, $1, $$ and $@. */
function withoutVariables(line) {
  for (let before = ""; before !== line; ) {
    before = line;
    line = line.replace(/\$\{[^{}]*\}/g, "");
  }
  return line.replace(/\$(?:[A-Za-z_][A-Za-z0-9_]*|[0-9@#$?!*-])/g, "");
}

/** The quoted words of a piece of zsh that make a sentence, with their variables already taken out: not empty, with a space (a path
    it writes to, or a word launchd answers, is none), and not a line of the launch job's own (the plist it writes to a file, each
    starting with "<" or a tab). */
const sentencesIn = (piece) =>
  [...piece.matchAll(QUOTED)].map((word) => (word[1] ?? word[2]).replace(/\\"/g, '"').trim()).filter((said) => said !== "" && /\s/.test(said) && !said.startsWith("<") && !said.startsWith("\\t"));

/** The sentences get-studio.sh prints, from its text, each with its variables taken out: the quoted words given to say, stop,
    drop_run, distrust, echo and print, up to the end of that command; and the sentences kept in a variable that one of them says or
    puts in a sentence (`found="…"`, `not_ready="…"`, and the words for each Applications folder, by way of `place=${place_words[i]}`).
    Comments are no sentence. */
function getStudioSentences(text) {
  const lines = text.split("\n");
  const out = [];
  const spoken = new Set();
  for (const [index, raw] of lines.entries()) {
    if (/^\s*#/.test(raw)) continue;
    for (const command of raw.matchAll(/(?:^|[\s;|&({])(say|stop|drop_run|distrust|echo|print)\s+(.*)$/g)) {
      // Up to the end of the command (a redirection, ||, && or ;), each ${name…} first made $name, so that what it holds is no end.
      let words = command[2];
      for (let before = ""; before !== words; ) {
        before = words;
        words = words.replace(/\$\{([A-Za-z_]\w*)[^{}]*\}/g, "$$$1").replace(/\$\{[^{}]*\}/g, "");
      }
      const rest = words.split(/\s(?:\|\||&&|;)\s|\s\d?>/)[0];
      for (const name of rest.matchAll(/\$([A-Za-z_]\w*)/g)) spoken.add(name[1]);
      for (const said of sentencesIn(withoutVariables(rest))) out.push([`get-studio.sh line ${index + 1}`, said]);
    }
  }
  // A variable said by way of another (place=${place_words[i]}) is said too.
  for (let size = 0; size !== spoken.size; ) {
    size = spoken.size;
    for (const raw of lines) {
      const via = raw.match(/^\s*(?:local\s+)?([A-Za-z_]\w*)=\$\{?([A-Za-z_]\w*)/);
      if (via && spoken.has(via[1])) spoken.add(via[2]);
    }
  }
  for (const [index, raw] of lines.entries()) {
    if (/^\s*#/.test(raw)) continue;
    // At the line's start, or after || , && or ; (`[[ -n $found ]] || found="…"`).
    const kept = raw.match(/(?:^|[;&|])\s*(?:local\s+)?([A-Za-z_]\w*)=(.*)$/);
    if (!kept || !spoken.has(kept[1])) continue;
    for (const said of sentencesIn(withoutVariables(kept[2]))) out.push([`get-studio.sh line ${index + 1}`, said]);
  }
  return out;
}


describe("the words a person reads", () => {
  it("never name node, Terminal, an engine, Sparkle or a path in Reel Kit's quiet set-up and install tables", () => {
    const tables = { QUIET_WHY, REFRESH_WHY, CUTOUT_WHY, INSTALL_SAY };
    for (const [name, table] of Object.entries(tables)) {
      const said = sentencesOf(table);
      assert.ok(said.length > 0, name);
      for (const [key, sentence] of said) {
        assert.equal(typeof sentence, "string", `${name}.${key}`);
        assert.doesNotMatch(sentence, NOT_SAID, `${name}.${key}: ${sentence}`);
      }
    }
    // A ready Reel Kit with one part, or only its cutout, waiting for a newer BRIMM Video Studio is said in fixed words too.
    for (const key of ["cutoutStale", "partStale"]) assert.equal(typeof INSTALL_SAY[key], "string", `INSTALL_SAY.${key}`);
    const shared = sharedWhy();
    assert.deepEqual(shared.map(([key]) => key), ["notFile", "unread"]);
    for (const [key, sentence] of shared) assert.doesNotMatch(sentence, NOT_SAID, `SHARED_WHY.${key}: ${sentence}`);
  });

  it("never name them in the sentences the pasted line's script prints", () => {
    const said = getStudioSentences(source("../studio-app/get-studio.sh"));
    // The script's sentences are found: the ones a person reads at its start, its end and on its way.
    for (const sentence of [
      "This is for a Mac.",
      "The download did not come whole, so nothing was changed. Paste the line again.",
      "Downloading BRIMM Video Studio, build .",
      "Handing over to the new copy.",
      "The download is not a BRIMM Video Studio this line trusts (), so nothing was changed.",
      "its signature",
      "your own Applications folder",
      "The install ended without saying how. Open BRIMM Video Studio to see how this Mac stands.",
      "BRIMM Video Studio is still being installed, and goes on by itself. This window can be closed."
    ]) {
      assert.ok(said.some(([, text]) => text === sentence), sentence);
    }
    assert.ok(said.length >= 25, `${said.length} sentences`);
    // The script holds no exception: its usage line too says in plain words what to do, naming no path.
    assert.ok(said.some(([, text]) => text === "The line's words are not right: copy the whole line again from Jason's message."), "the usage line");
    const breaking = said.filter(([, sentence]) => NOT_SAID.test(sentence)).map(([, sentence]) => sentence);
    assert.deepEqual(breaking, []);
  });

  it("finds a sentence that names one, in say, stop and a sentence kept to say later, with the variables taken out", () => {
    const text = [
      '# A comment that names /usr/bin/true is no sentence.',
      'say "Open Terminal, then paste it again."',
      'thing || stop "Build $n of it is in ${place_dirs[i]}/x."',
      'found="It is in /Applications now."',
      'other="Not said, so /no sentence of the script."',
      'say $\'\\t<key>Label</key>\'',
      'print -r -- $$ > "$lock/pid"',
      '[[ -n $found ]] && say "$found"'
    ].join("\n");
    assert.deepEqual(getStudioSentences(text), [
      ["get-studio.sh line 2", "Open Terminal, then paste it again."],
      ["get-studio.sh line 3", "Build  of it is in /x."],
      ["get-studio.sh line 4", "It is in /Applications now."]
    ]);
  });
});
