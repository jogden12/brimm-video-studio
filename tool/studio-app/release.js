// What may be released, and whether the appcast generate_appcast wrote is one Studio and Sparkle read as they should (Phase 7). It
// reads the appcast with the same reader upkeep's update check uses (update-check.js appcastItems), so what passes here is what a Mac's upkeep reads.
// Imports only what it needs, so the release script can run it on any computer. Nothing here fetches, signs or publishes anything.
// The version says nothing of the channel: every release's item is tagged beta, for the early Macs, and only promotion takes that tag
// off, so no earlier item's tag may change in a run. Nothing in the appcast may make a Mac ask a person or wait, and it is never signed
// as a whole, since promotion edits it.
//   node release.js facts <app>                                         version, build and the zip's name, a tab between
//   node release.js may <appcast> <version> <build> <zip>               ends with 0, or with 1 and why; an appcast not there is the first release
//   node release.js check <appcast> <before> <version> <build> <zip>
//                                                                       ends with 0, or with 1 and why. <before> is the appcast as it
//                                                                       was before the run, or a path that is not there when there was none
//   node release.js enclosures <appcast> <build>                        for each enclosure of that build's item, the zip first: the file's
//                                                                       name and the enclosure's url as the appcast has it, a tab between
//   node release.js newest <appcast>                                    the newest build in the appcast (0 when it has no item Studio reads)
//   node release.js signed <appcast> <build> <zip file> <public key>    ends with 0, or with 1 and why: whether that build's item offers
//                                                                       the zip signed by the update key whose public half is given
// A refusal is said on stdout. A fault in the command is said on stderr and ends with 2.
import { createPublicKey, verify } from "node:crypto";
import { readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { VERSION, buildOf, isInstalled } from "../build.js";
import { isMain } from "../is-main.js";
import { APPCAST_MAX_CHARS, appcastItems } from "../update-check.js";

/** Where the zips and deltas are published, and the bucket that serves them. */
export const RELEASES_URL = "https://updates.thebrimminsights.com/releases/";
export const BUCKET = "brimm-studio-updates";

/** An EdDSA signature as generate_appcast writes it: 64 bytes in base64, 88 characters. */
const SIGNATURE = /^[A-Za-z0-9+/]{86}==$/;
/** What may follow RELEASES_URL in an enclosure's url: one file name, percent-encoded, with no folder, query or hash. */
const URL_NAME = /^[A-Za-z0-9._~%+-]+$/;

export const TOO_LONG = "The appcast is longer than Studio reads. Take its oldest items out first.";
export const FEED_SIGNED = "The appcast carries a signature of its own, so taking a tag off an item would break it. A release's feed is never signed.";
export const ASKS_A_PERSON =
  "The appcast marks an item critical, informational or major, or rolls it out in phases, so a Mac would ask a person or wait. A release carries none of these.";
export const untagged = (build) => `The appcast's item for build ${build} is not tagged beta, so it would reach the proven Macs before it is promoted.`;
export const retagged = (build) => `The appcast's item for build ${build}, released before, is not tagged as it was.`;
export const noDownload = (build) => `The appcast's item for build ${build} has no download of its own, so Sparkle would take it as information only.`;

export const NOT_SIGNED_BY_PIN =
  "The new zip's signature does not check against the update key pinned in sparkle.pin.json, so the login keychain signed it with another key.";

/** The zip build-app.sh makes for `version`. */
export const zipName = (version) => `BRIMM-Video-Studio-${version}.zip`;

/** The value of the attribute `name` on the tag `tag`, or undefined when it is not there. */
function attribute(tag, name) {
  const found = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`).exec(tag);
  return found ? (found[1] ?? found[2]).trim() : undefined;
}

/** The `<enclosure …>` tags of the text `part`, each { url, signature }. */
const enclosureTags = (part) => (part.match(/<enclosure\b[^>]*>/g) ?? []).map((tag) => ({ url: attribute(tag, "url") ?? "", signature: attribute(tag, "sparkle:edSignature") ?? "" }));

/** An item's text split into what is outside `<sparkle:deltas>` and what is inside it ("" when it has none). */
function deltasApart(text) {
  const deltas = /<sparkle:deltas\b[^>]*>([\s\S]*?)<\/sparkle:deltas>/.exec(text);
  return deltas ? { main: text.slice(0, deltas.index) + text.slice(deltas.index + deltas[0].length), deltas: deltas[1] } : { main: text, deltas: "" };
}

/** The `<enclosure …>` tags of an item's text, each { url, signature }: those outside `<sparkle:deltas>` first, then the deltas'. */
function enclosuresOf(text) {
  const { main, deltas } = deltasApart(text);
  return [...enclosureTags(main), ...enclosureTags(deltas)];
}

/** The file name an enclosure's url gives under RELEASES_URL, decoded, or "" when it is not one plain file there. A name that holds a
    slash, a quote, a backslash, a dollar sign, a backquote or a control character is not one, since it goes into printed commands. */
function fileNameOf(url) {
  if (!url.startsWith(RELEASES_URL)) return "";
  const rest = url.slice(RELEASES_URL.length);
  if (!URL_NAME.test(rest)) return "";
  let name;
  try {
    name = decodeURIComponent(rest);
  } catch {
    return "";
  }
  return name === "." || name === ".." || /[/\\"'`$\u0000-\u001f\u007f]/.test(name) ? "" : name;
}

/** `xml` without its comments, walked with indexOf as update-check.js walks it, so that the time taken follows the length of the text.
    A comment that is never closed takes the rest of the text with it. */
function withoutComments(xml) {
  let out = "";
  let at = 0;
  for (;;) {
    const open = xml.indexOf("<!--", at);
    if (open < 0) return out + xml.slice(at);
    out += xml.slice(at, open);
    const close = xml.indexOf("-->", open + 4);
    if (close < 0) return out;
    at = close + 3;
  }
}

/** The newest build among the items Studio reads in the appcast `xml`, or 0 when it has none. */
export function newestBuild(xml) {
  return Math.max(0, ...appcastItems(String(xml)).map((it) => it.build));
}

/** Why the release of `version`, `build` and `zip` may not go into the appcast `xml` (null when there is none yet), or "". */
export function mayFault(xml, { version, build, zip }) {
  if (xml === null) return "";
  const items = appcastItems(xml);
  const newest = newestBuild(xml);
  if (newest >= build) return `Build ${build} is not above the feed's newest, ${newest}. A release needs a higher build number.`;
  // Every enclosure in the text counts, even one in an item Studio does not read, since the zip's name must be new to the folder too.
  const named = (String(xml).match(/<enclosure\b[^>]*>/g) ?? []).some((tag) => (attribute(tag, "url") ?? "").split("/").pop() === zip);
  if (items.some((it) => it.version === version) || named) return `The feed already has ${version}. A release needs a new version.`;
  return "";
}

/** Why the appcast `xml` that generate_appcast wrote is not one to publish for this release, in one sentence, or "". `beforeXml` is the
    appcast as it was before the run, or null when there was none: generate_appcast makes an item for every archive in the folder, so
    an item whose build is neither this release's nor an earlier one's comes from a zip this release did not make. */
export function checkFault(xml, { version, build, zip }, beforeXml = null) {
  const text = String(xml);
  if (text.length > APPCAST_MAX_CHARS) return TOO_LONG;
  // Promotion takes a tag off one item, which a signature over the whole feed would no longer match.
  if (/sparkle-signatures/i.test(text)) return FEED_SIGNED;
  if (/<sparkle:(criticalUpdate|informationalUpdate|minimumAutoupdateVersion|phasedRolloutInterval)\b/.test(withoutComments(text))) return ASKS_A_PERSON;
  const items = appcastItems(text);
  const earlier = new Map(appcastItems(String(beforeXml ?? "")).map((it) => [it.build, it]));
  for (const it of items) {
    if (it.build !== build && !earlier.has(it.build)) return `The appcast has an item for build ${it.build}, which this release did not make. Take that zip out of the releases folder first.`;
  }
  // Every release stays in the feed: an item the appcast had before the run that is gone now would leave the Macs on it.
  const present = new Set(items.map((it) => it.build));
  const lost = [...earlier.keys()].filter((n) => !present.has(n)).sort((a, b) => a - b);
  if (lost.length > 0) return `The appcast no longer has an item for build ${lost[0]}, released before. Put that build's zip back in the releases folder first.`;
  const mine = items.filter((it) => it.build === build);
  if (mine.length === 0) return `The appcast has no item for build ${build} that Studio can read.`;
  for (const it of mine) {
    if (it.version !== version) return `The appcast's item for build ${build} says version ${it.version}, not ${version}.`;
    if (it.channel !== "beta") return untagged(build);
    if (!enclosuresOf(it.text).some((e) => e.url === `${RELEASES_URL}${zip}`)) return `The appcast's item for build ${build} does not offer ${RELEASES_URL}${zip}.`;
  }
  // Only promotion changes a tag: a run that tags an earlier item, or takes its tag off, would move it between the early and proven Macs.
  for (const it of items) {
    if (earlier.has(it.build) && it.channel !== earlier.get(it.build).channel) return retagged(it.build);
  }
  for (const it of items) {
    if (enclosureTags(deltasApart(it.text).main).length === 0) return noDownload(it.build);
  }
  for (const it of items) {
    for (const e of enclosuresOf(it.text)) {
      if (fileNameOf(e.url) === "") return `The appcast's item for build ${it.build} has a download that is not one file under ${RELEASES_URL}.`;
      if (!SIGNATURE.test(e.signature)) return `The appcast's item for build ${it.build} has a download without a whole EdDSA signature.`;
    }
  }
  // Every enclosure in the text, its comments taken out, is checked too: an item Studio's reader passes over (a version not in 1.2.3
  // form, an item too long) is still one Sparkle may read.
  for (const e of enclosuresOf(withoutComments(text))) {
    if (fileNameOf(e.url) === "") return `The appcast has a download that is not one file under ${RELEASES_URL}.`;
    if (!SIGNATURE.test(e.signature)) return "The appcast has a download without a whole EdDSA signature.";
  }
  return "";
}

/** Whether `signature` (base64) is the EdDSA signature of `bytes` by the update key whose public half is `publicKey` (standard base64,
    as sparkle.pin.json keeps it). Anything that cannot be read, or that throws, is not verified. */
function verifies(bytes, signature, publicKey) {
  try {
    const raw = Buffer.from(String(publicKey), "base64");
    if (raw.length !== 32) return false;
    const key = createPublicKey({ key: { kty: "OKP", crv: "Ed25519", x: raw.toString("base64url") }, format: "jwk" });
    return verify(null, bytes, key, Buffer.from(String(signature), "base64"));
  } catch {
    return false;
  }
}

/** Why the new zip, `zipBytes`, is not the one this build's item offers signed by the pinned update key `publicKey`, in one sentence,
    or "". generate_appcast signs with the key in the login keychain, which this never reads: a signature that checks against the pin
    proves the keychain's key is the pinned one. Every enclosure of this build's items that names the zip must check. */
export function signatureFault(xml, { build, zip }, zipBytes, publicKey) {
  const offered = appcastItems(String(xml))
    .filter((it) => it.build === build)
    .flatMap((it) => enclosuresOf(it.text))
    .filter((e) => fileNameOf(e.url) === zip);
  if (offered.length === 0) return `The appcast's item for build ${build} does not offer ${RELEASES_URL}${zip}.`;
  return offered.every((e) => verifies(zipBytes, e.signature, publicKey)) ? "" : NOT_SIGNED_BY_PIN;
}

/** The enclosures of `build`'s items in `xml`, the zip first and then its deltas, each { name, url }: the file's name and the
    enclosure's own url, as the appcast has it. */
export function enclosuresFor(xml, build) {
  const found = [];
  for (const it of appcastItems(String(xml))) {
    if (it.build !== build) continue;
    for (const e of enclosuresOf(it.text)) {
      const name = fileNameOf(e.url);
      if (name !== "" && !found.some((f) => f.name === name)) found.push({ name, url: e.url });
    }
  }
  return found;
}

/** The file names of the enclosures of `build`'s items in `xml`, the zip first and then its deltas. */
export const enclosureNames = (xml, build) => enclosuresFor(xml, build).map((e) => e.name);

/** The release's facts from the app's own build.json: { version, build, zip }, or { refusal }. Its channel, if it has one, is not read. */
export function factsOf(app) {
  const build = buildOf(join(app, "Contents", "Resources", "Studio"));
  if (!isInstalled(build) || build.broken) return { refusal: "The app's build.json cannot be read, so what it would release is not known." };
  return { version: build.version, build: build.build, zip: zipName(build.version) };
}

/** The text of the file `file`, or null when it is not there. Any other failure throws. */
function readIfThere(file) {
  try {
    return readFileSync(file, "utf8");
  } catch (e) {
    if (e && e.code === "ENOENT") return null;
    throw e;
  }
}

/** The release named by `args` (version, build, zip), or { fault }. */
function releaseOf([version, build, zip]) {
  if (typeof version !== "string" || !VERSION.test(version)) return { fault: "The version is not one like 1.0.0 or 1.0.0-beta.1." };
  if (typeof build !== "string" || !/^\d+$/.test(build) || !Number.isSafeInteger(Number(build)) || Number(build) <= 0) return { fault: "The build is not a whole number above 0." };
  if (zip !== zipName(version)) return { fault: "The zip's name is not the one build-app.sh gives this version." };
  return { version, build: Number(build), zip };
}

/** Runs the command line `args`: { text, status } to print and end with, or { fault }. */
function command(args) {
  const [which, file, ...rest] = args;
  const counts = { facts: 0, may: 3, check: 4, enclosures: 1, newest: 0, signed: 3 };
  if (!(which in counts)) return { fault: "The first word is not facts, may, check, enclosures, newest or signed." };
  if (typeof file !== "string" || rest.length !== counts[which]) return { fault: `${which} was not given what it takes.` };
  const said = (refusal) => ({ text: refusal ? `${refusal}\n` : "", status: refusal ? 1 : 0 });
  if (which === "facts") {
    const facts = factsOf(file);
    if (facts.refusal) return said(facts.refusal);
    return { text: `${[facts.version, facts.build, facts.zip].join("\t")}\n`, status: 0 };
  }
  let xml;
  try {
    xml = readIfThere(file);
  } catch {
    return said("The appcast in the releases folder cannot be read.");
  }
  if (which === "enclosures") {
    if (!/^\d+$/.test(rest[0])) return { fault: "The build is not a whole number above 0." };
    if (xml === null) return said("There is no appcast in the releases folder.");
    // A url from checkFault's appcast holds no tab or line end: URL_NAME allows neither.
    return { text: enclosuresFor(xml, Number(rest[0])).map(({ name, url }) => `${name}\t${url}\n`).join(""), status: 0 };
  }
  if (which === "newest") {
    if (xml === null) return said("There is no appcast in the releases folder.");
    return { text: `${newestBuild(xml)}\n`, status: 0 };
  }
  if (which === "signed") {
    const [build, zipFile, publicKey] = rest;
    if (!/^\d+$/.test(build) || !Number.isSafeInteger(Number(build)) || Number(build) <= 0) return { fault: "The build is not a whole number above 0." };
    if (xml === null) return said("There is no appcast in the releases folder.");
    let zipBytes;
    try {
      zipBytes = readFileSync(zipFile);
    } catch {
      return said("The new zip cannot be read, so its signature was not checked.");
    }
    return said(signatureFault(xml, { build: Number(build), zip: basename(zipFile) }, zipBytes, publicKey));
  }
  if (which === "may") {
    const release = releaseOf(rest);
    return release.fault ? release : said(mayFault(xml, release));
  }
  const [beforeFile, ...named] = rest;
  const release = releaseOf(named);
  if (release.fault) return release;
  if (xml === null) return said("There is no appcast in the releases folder.");
  let before;
  try {
    before = readIfThere(beforeFile);
  } catch {
    return said("The appcast as it was before this release cannot be read.");
  }
  return said(checkFault(xml, release, before));
}

if (isMain(import.meta.url)) {
  const made = command(process.argv.slice(2));
  if (made.fault) {
    process.stderr.write(`${made.fault}\n`);
    process.exitCode = 2;
  } else {
    process.stdout.write(made.text);
    process.exitCode = made.status;
  }
}
