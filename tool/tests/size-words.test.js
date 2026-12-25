// A size is said one way wherever Studio says one. On 24 Dec 2026 the library window's list said "204 KB" of a recording, and the Delete from
// Dropbox… dialog said "199 KB" of the same file: the window counted in thousands, as Finder does, and Node in 1024s. The window's rule is the
// rule (Library.swift sizeWords). Node's is the same one (kinds.js sizeText, and add.js partWords for how far a copy has got), and both are held
// here to one table of cases, tests/fixtures/size-words.json, so that neither can change alone. The window's half is asked through studio-check.
import { before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { partWords } from "../add.js";
import { sizeText, unlabelled } from "../kinds.js";
import { check, checkerPath, noChecker } from "./studio-app-check.js";

/** The one table: [bytes, what is said], in rising order. */
const SIZES = JSON.parse(readFileSync(new URL("./fixtures/size-words.json", import.meta.url), "utf8")).sizes;
const UNITS = ["B", "KB", "MB", "GB", "TB"];
/** The number and the unit of what is said: "12.5 GB" is ["12.5", "GB"]. */
const partsOf = (says) => says.split(" ");

describe("the table of sizes", () => {
  it("holds whole numbers of bytes in rising order, each said as a number and a unit, with every unit and both sides of each change of unit", () => {
    for (const [bytes, says] of SIZES) {
      assert.ok(Number.isSafeInteger(bytes) && bytes >= 0, String(bytes));
      assert.match(says, /^\d+(\.[1-9])? (B|KB|MB|GB|TB)$/, `${bytes}: ${says}`);
    }
    assert.deepEqual(SIZES.map(([bytes]) => bytes), SIZES.map(([bytes]) => bytes).sort((a, b) => a - b));
    assert.deepEqual([...new Set(SIZES.map(([, says]) => partsOf(says)[1]))], UNITS);
    // The last size said in each unit and the first said in the next are a byte apart, so the table says where each unit begins.
    const said = Object.fromEntries(SIZES);
    for (const [last, first] of [[999, 1000], [999499, 999500], [999499999, 999500000], [999949999999, 999950000000]]) {
      assert.notEqual(partsOf(said[last])[1], partsOf(said[first])[1], `${last} and ${first}`);
    }
  });

  it("holds the recording of 24 Dec 2026, of 203,9xx bytes, as the window's list said it", () => {
    assert.equal(Object.fromEntries(SIZES)[203950], "204 KB");
  });
});

describe("a size from Node (kinds.js sizeText)", () => {
  it("is said as the table has it", () => {
    assert.deepEqual(SIZES.map(([bytes]) => [bytes, sizeText(bytes)]), SIZES);
  });

  it("names a video that has no label by the same size", () => {
    for (const [bytes, says] of SIZES) {
      assert.equal(unlabelled("Talk.mov", bytes), `a video of ${says}`);
      assert.equal(unlabelled("GMT20261013-142933_Recording.mp4", bytes), `a Zoom download of ${says}`);
    }
  });
});

describe("how far a copy has got (add.js partWords)", () => {
  it("says the whole of each size as the table has it, after its own number", () => {
    for (const [bytes, says] of SIZES) assert.equal(partWords(bytes, bytes), `${partsOf(says)[0]} of ${says}`);
  });

  it("says the part in the unit of the whole, as a size's number is said in that unit", () => {
    for (const [done, total, says] of [
      [0, 64, "0 of 64 B"],
      [32, 64, "32 of 64 B"],
      [0, 203950, "0 of 204 KB"],
      [101975, 203950, "102 of 204 KB"],
      [0, 310000000, "0 of 310 MB"],
      [64000000, 200000000, "64 of 200 MB"],
      // A part below the whole's unit is said in the whole's all the same: 400 KB of 4.2 GB is no tenth of a GB yet.
      [400000, 4200000000, "0 of 4.2 GB"],
      [1200000000, 4200000000, "1.2 of 4.2 GB"],
      [1288490189, 4509715660, "1.3 of 4.5 GB"],
      [4000000000, 4200000000, "4 of 4.2 GB"],
      [3100000000, 12500000000, "3.1 of 12.5 GB"],
      [500000000000, 1500000000000, "0.5 of 1.5 TB"],
      // A whole whose rounded number reaches 1000 is said in the next unit, and so is its part.
      [500000000, 999500000, "0.5 of 1 GB"]
    ]) {
      assert.equal(partWords(done, total), says, `${done} of ${total}`);
    }
  });
});

describe("the made-up lines the window's tests read (tests/fixtures/add and files)", () => {
  const read = (name) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8");
  const SIZE = /^\d+(\.\d)? (B|KB|MB|GB|TB)$/;

  it("say each size as Node says it: a video's name and a line's detail by their bytes, and a step by how far it has got", () => {
    let held = 0;
    for (const name of ["add/folder.json", "add/mixed.json", "add/refused.json", "add/garbled.json"]) {
      const look = JSON.parse(read(name));
      for (const item of look.items) {
        if (item === null) continue;
        assert.ok(item.name.endsWith(` of ${sizeText(item.bytes)}`), `${name}: ${item.name} for ${item.bytes} bytes`);
        held += 1;
      }
      for (const line of look.lines) {
        // A detail says one size at most, that of its line's videos in all.
        const said = (line.detail ?? "").split(" · ").filter((part) => SIZE.test(part));
        if (said.length === 0) continue;
        assert.deepEqual(said, [sizeText(line.items.reduce((sum, at) => sum + look.items[at].bytes, 0))], `${name}: ${line.detail}`);
        held += 1;
      }
    }
    for (const name of ["add/events.jsonl", "files/lines.jsonl"]) {
      for (const event of read(name).split("\n").filter(Boolean).map((line) => JSON.parse(line))) {
        if (event.event !== "progress" || !Number.isInteger(event.done) || !Number.isInteger(event.total)) continue;
        assert.ok(event.words.endsWith(` · ${partWords(event.done, event.total)}`), `${name}: ${event.words} for ${event.done} of ${event.total} bytes`);
        held += 1;
      }
    }
    // Eight names, three details and four steps: a fixture that loses its sizes is seen.
    assert.equal(held, 15);
  });
});

describe("a size in the library window (Library.swift sizeWords)", { skip: noChecker }, () => {
  before(
    () => {
      if (!noChecker) checkerPath();
    },
    { timeout: 200000 }
  );

  it("is said as the table has it", () => {
    const ran = check("size-words", SIZES.map(([bytes]) => String(bytes)));
    assert.equal(ran.status, 0, `studio-check size-words ended with ${ran.status}: ${ran.stderr}`);
    assert.deepEqual(ran.json.map((says, at) => [SIZES[at][0], says]), SIZES);
  });

  it("says every size of a sweep as Node does: each size to 2,100 bytes, the bytes beside each change of unit and of rounding, and sizes of every length", () => {
    const sweep = new Set();
    for (let bytes = 0; bytes <= 2100; bytes += 1) sweep.add(bytes);
    // Beside each power of a thousand's multiples where a unit begins or a rounded number changes: 1, 1.05, 1.5, 9.95, 99.95, 999.5 and the like.
    for (let power = 3; power <= 14; power += 1) {
      for (const times of [1, 1.05, 1.15, 1.25, 1.5, 2.5, 9.5, 9.95, 9.995, 9.9995, 9.99995]) {
        const at = Math.round(times * 10 ** power);
        for (const beside of [-2, -1, 0, 1, 2]) sweep.add(at + beside);
      }
    }
    // And 1,500 sizes of 1 to 15 digits, the same ones in every run.
    let seed = 20261224;
    const next = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    for (let n = 0; n < 1500; n += 1) sweep.add(Math.floor(next() * 10 ** (1 + (n % 15))));
    const sizes = [...sweep];
    assert.ok(sizes.length > 3500 && sizes.every((bytes) => Number.isSafeInteger(bytes) && bytes >= 0 && bytes < 1e15), String(sizes.length));
    const ran = check("size-words", sizes.map(String));
    assert.equal(ran.status, 0, `studio-check size-words ended with ${ran.status}: ${ran.stderr}`);
    assert.equal(ran.json.length, sizes.length);
    // The first few the two say differently, as [bytes, the window's, Node's]: none.
    assert.deepEqual(sizes.map((bytes, at) => [bytes, ran.json[at], sizeText(bytes)]).filter(([, window, node]) => window !== node).slice(0, 5), []);
  });

  it("says nothing of a size below 0, and takes only whole numbers of bytes", () => {
    assert.deepEqual(check("size-words", ["-1", "0"]).json, [null, "0 B"]);
    for (const words of [[], ["1.5"], ["many"]]) {
      const ran = check("size-words", words);
      assert.equal(ran.status, 2, JSON.stringify(words));
      assert.equal(ran.stdout, "");
    }
  });
});
