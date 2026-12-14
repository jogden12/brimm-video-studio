// The names Sallie gives the HyperFrames projects Studio makes (spec 2026-12-14-project-names-design; Jason, 14 December 2026: "brimm
// video studio should ask what the name is before sending so that it does not have to be renamed in hyperframes").
//
// What the app does with a name, read from HyperFrames.app 0.1.0 (b1722): it shows the base name of the project's entry in its projects
// folder, which for a folder Studio opens is a link named after Studio's folder, and it names exports after it. It never reads meta.json's
// name. When that name is taken in its projects folder (compared NFC, whatever its case) it names the link "<name> 2" without a word, and
// Studio's export match by name then misses her exports: so a name taken there, or by another of Studio's folders, is refused here.
// Renaming in the app renames only its link. The app refuses ":" "/" and "\" in a name; Studio's fileSafe turns those, and what Dropbox
// refuses (the app's projects folder is in Dropbox), into "-".
//
// Only nameTaken and appProjectsFolder read the disk: a settings file and folder listings. Nothing here writes.
import { lstatSync, readFileSync, readdirSync, readlinkSync } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { fileSafe } from "./names.js";
import { workFolder } from "./settings.js";

/** Line 1, approved by Jason word for word: asked before a main project is made while the video's name is still its file's. */
export const NAME_ASK = "What do you want to call this video? HyperFrames shows that name.";

/** The name a Reel is offered: the main video's name and the Reel's number, as "Pricing talk Reel 2", file-safe. */
export const reelSuggestion = (name, n) => fileSafe(`${name} Reel ${n}`);

/** Line 2, approved: the card that offers Reel `n` its suggested name, as AskUserQuestion's questions. Her skill asks it word for word. */
export const reelNameCard = (n, suggestion) => ({
  questions: [{
    question: `Call Reel ${n} “${suggestion}” in HyperFrames?`,
    header: "Reel name",
    multiSelect: false,
    options: [{ label: "Yes", description: "" }, { label: "Another name", description: "" }]
  }]
});

/** Line 3, approved: a name another project has already. */
export const takenWords = (name) => `There is a HyperFrames project called “${name}” already. Say another name.`;

/** The characters fileSafe changes to a dash that she can see, as names.js has them. */
const UNSHOWN = /[/\\:*?"<>|]/g;

/** Line 4, approved: the characters of `text` the project's name can't hold, each once, in the order they come, and the name it gets, `called`
    (its file-safe form, or a main video's later project, "<name> 2"); "" when there is none (a change of spaces alone is not said). */
export function changedWords(text, called = fileSafe(text)) {
  const found = [...new Set(String(text ?? "").match(UNSHOWN) ?? [])];
  if (!found.length) return "";
  return `HyperFrames can't show ${found.map((c) => `“${c}”`).join(" or ")}, so it is called “${called}”.`;
}

/** A name as the app compares it: composed, whatever its case. */
const keyOf = (name) => String(name).normalize("NFC").toLowerCase();

/** The app's projects folder: `current` in its projects-folder.json when that is an absolute path, else ~/.hyperframes-studio, its default. */
export function appProjectsFolder(home) {
  try {
    const { current } = JSON.parse(readFileSync(join(home, "Library", "Application Support", "HyperFrames", "projects-folder.json"), "utf8"));
    if (typeof current === "string" && isAbsolute(current)) return current;
  } catch {
    // No setting, or one that can't be read: the app's default.
  }
  return join(home, ".hyperframes-studio");
}

/** The names in `folder`, or none when it can't be read. */
function namesIn(folder) {
  try {
    return readdirSync(folder);
  } catch {
    return [];
  }
}

/** Whether `path` is a link to `dir`. */
function linksTo(path, dir) {
  try {
    if (!lstatSync(path).isSymbolicLink()) return false;
    return keyOf(resolve(dirname(path), readlinkSync(path))) === keyOf(resolve(dir));
  } catch {
    return false;
  }
}

/** Whether the project name `name` is taken for a project to be made at `dir`: by a folder or file of that name in any episode's work folder in
    BRIMM Video Work but `dir` itself, or by an entry of the app's projects folder but a link to `dir` (a project made again where it was). */
export function nameTaken({ home, name, dir }) {
  const key = keyOf(name);
  const root = workFolder(home);
  for (const episode of namesIn(root)) {
    for (const entry of namesIn(join(root, episode))) {
      if (keyOf(entry) === key && keyOf(join(root, episode, entry)) !== keyOf(resolve(dir))) return true;
    }
  }
  const app = appProjectsFolder(home);
  return namesIn(app).some((entry) => keyOf(entry) === key && !linksTo(join(app, entry), dir));
}
