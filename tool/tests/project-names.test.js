// The names Sallie gives HyperFrames projects (spec 2026-12-14-project-names-design): the four lines Jason approved, the Reel's
// suggestion and card, and whether a name is taken among Studio's folders and the app's projects folder. No test runs the app.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { NAME_ASK, appProjectsFolder, changedWords, nameTaken, reelNameCard, reelSuggestion, takenWords } from "../project-names.js";

function home(t) {
  const dir = mkdtempSync(join(tmpdir(), "brimm-project-names-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}
const work = (h, ...parts) => join(h, "BRIMM Video Work", ...parts);
const settingFile = (h) => join(h, "Library", "Application Support", "HyperFrames", "projects-folder.json");

describe("Sallie's words", () => {
  it("asks the video's name in Jason's words", () => {
    assert.equal(NAME_ASK, "What do you want to call this video? HyperFrames shows that name.");
  });

  it("suggests the main video's name and the Reel's number, file-safe", () => {
    assert.equal(reelSuggestion("Pricing talk", 2), "Pricing talk Reel 2");
    assert.equal(reelSuggestion("Pricing: what?", 3), "Pricing- what- Reel 3");
  });

  it("asks the Reel's name on one card, Yes or Another name", () => {
    assert.deepEqual(reelNameCard(2, "Pricing talk Reel 2"), {
      questions: [{
        question: "Call Reel 2 “Pricing talk Reel 2” in HyperFrames?",
        header: "Reel name",
        multiSelect: false,
        options: [{ label: "Yes", description: "" }, { label: "Another name", description: "" }]
      }]
    });
  });

  it("says a name is taken", () => {
    assert.equal(takenWords("Pricing talk"), "There is a HyperFrames project called “Pricing talk” already. Say another name.");
  });

  it("names each character HyperFrames can't show, and the name it gets", () => {
    assert.equal(changedWords("Pricing: what to charge"), "HyperFrames can't show “:”, so it is called “Pricing- what to charge”.");
    assert.equal(changedWords("Pricing: what to charge?"), "HyperFrames can't show “:” or “?”, so it is called “Pricing- what to charge-”.");
    assert.equal(changedWords("A: b: c"), "HyperFrames can't show “:”, so it is called “A- b- c”.");
    assert.equal(changedWords("A: b", "A- b 2"), "HyperFrames can't show “:”, so it is called “A- b 2”.");
  });

  it("says nothing when only spaces change, or nothing does", () => {
    assert.equal(changedWords("Pricing  talk "), "");
    assert.equal(changedWords("Sallie's talk"), "");
  });
});

describe("the app's projects folder", () => {
  it("is the setting's current folder", (t) => {
    const h = home(t);
    mkdirSync(join(h, "Library", "Application Support", "HyperFrames"), { recursive: true });
    writeFileSync(settingFile(h), JSON.stringify({ current: join(h, "Dropbox", "HyperFrames"), former: [] }));
    assert.equal(appProjectsFolder(h), join(h, "Dropbox", "HyperFrames"));
  });

  it("is ~/.hyperframes-studio with no setting, or one that can't be read", (t) => {
    const h = home(t);
    assert.equal(appProjectsFolder(h), join(h, ".hyperframes-studio"));
    mkdirSync(join(h, "Library", "Application Support", "HyperFrames"), { recursive: true });
    writeFileSync(settingFile(h), "not json");
    assert.equal(appProjectsFolder(h), join(h, ".hyperframes-studio"));
    writeFileSync(settingFile(h), JSON.stringify({ current: "relative/path" }));
    assert.equal(appProjectsFolder(h), join(h, ".hyperframes-studio"));
  });
});

describe("whether a name is taken", () => {
  it("is not, with no folders at all", (t) => {
    const h = home(t);
    assert.equal(nameTaken({ home: h, name: "Pricing talk", dir: work(h, "ep A", "Pricing talk") }), false);
  });

  it("is, by a folder of that name in another episode's work folder, whatever its case", (t) => {
    const h = home(t);
    mkdirSync(work(h, "ep B", "pricing TALK"), { recursive: true });
    assert.equal(nameTaken({ home: h, name: "Pricing talk", dir: work(h, "ep A", "Pricing talk") }), true);
  });

  it("is, by a folder of that name in the same episode's work folder, written in another accent form", (t) => {
    const h = home(t);
    mkdirSync(work(h, "ep A", "Café talk"), { recursive: true });
    assert.equal(nameTaken({ home: h, name: "Café talk", dir: work(h, "ep A", "Café talk 2") }), true);
  });

  it("is not, by the project's own folder", (t) => {
    const h = home(t);
    mkdirSync(work(h, "ep A", "Pricing talk"), { recursive: true });
    assert.equal(nameTaken({ home: h, name: "Pricing talk", dir: work(h, "ep A", "Pricing talk") }), false);
  });

  it("is, by an entry of the app's projects folder", (t) => {
    const h = home(t);
    mkdirSync(join(h, ".hyperframes-studio", "Pricing talk"), { recursive: true });
    assert.equal(nameTaken({ home: h, name: "Pricing talk", dir: work(h, "ep A", "Pricing talk") }), true);
  });

  it("is, by a link in the app's folder to another project", (t) => {
    const h = home(t);
    mkdirSync(work(h, "ep B", "Old name"), { recursive: true });
    mkdirSync(join(h, ".hyperframes-studio"), { recursive: true });
    symlinkSync(work(h, "ep B", "Old name"), join(h, ".hyperframes-studio", "Pricing talk"), "dir");
    assert.equal(nameTaken({ home: h, name: "Pricing talk", dir: work(h, "ep A", "Pricing talk") }), true);
  });

  it("is not, by a link in the app's folder to the project's own folder, there or not", (t) => {
    const h = home(t);
    mkdirSync(join(h, ".hyperframes-studio"), { recursive: true });
    symlinkSync(work(h, "ep A", "Pricing talk"), join(h, ".hyperframes-studio", "Pricing talk"), "dir");
    assert.equal(nameTaken({ home: h, name: "Pricing talk", dir: work(h, "ep A", "Pricing talk") }), false);
  });

  it("looks in the folder the app's setting names", (t) => {
    const h = home(t);
    const folder = join(h, "Dropbox", "HyperFrames");
    mkdirSync(join(folder, "Pricing talk"), { recursive: true });
    mkdirSync(join(h, "Library", "Application Support", "HyperFrames"), { recursive: true });
    writeFileSync(settingFile(h), JSON.stringify({ current: folder }));
    assert.equal(nameTaken({ home: h, name: "Pricing talk", dir: work(h, "ep A", "Pricing talk") }), true);
  });
});
