// Builds the words review page for Jason from the list (tool/prompts.js) and the fixed words on the cards, the page and the command.
// Usage: node build.mjs <worktree> <out.html>
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const [, , tree, out] = process.argv;
const { STEPS, PROMPTS, NOT_HERE } = await import(pathToFileURL(join(tree, "tool/prompts.js")).href);

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);

const groups = [];
groups.push({ id: "cards", title: "The cards in her chat", note: "Fixed words on every prompt card and every “Did you mean” card.", items: [
  ["card-q", "Card question", "What would you like to do with <name>?"],
  ["card-q-none", "Card question, with no video under way", "What would you like to do?"],
  ["like-q", "“Did you mean” question", "Did you mean one of these?"],
  ["guide-label", "Last option on every card", "Show me the guide"],
  ["guide-desc", "…its line", "Every prompt, start to finish, and a flowchart."],
  ["none-label", "Last option on a “Did you mean” card", "None of these"],
  ["none-desc", "…its line", "Say it another way, or tell me what you'd like to get done."],
  ["page-open", "Said when the guide opens", "The guide is open in your browser."],
  ["page-not-made", "Said when the page can't be made", "The guide page could not be made on this Mac. Say it again. If it says this again, tell Jason."],
  ["no-support", "Said when the Mac isn't set up for it", "The guide page could not be made on this Mac: tell Jason."],
  ["page-not-opened", "Said when the browser won't open it", "The guide could not be opened in your browser. Say it again. If it says this again, tell Jason."]
] });
groups.push({ id: "page", title: "Fixed words on the guide page", note: "", items: [
  ["pg-title", "Title", "Studio guide"],
  ["pg-intro", "Opening line", "What to say in your Studio chat, step by step. Tap a step to see what you can say there."],
  ["pg-lane-main", "Lane name", "Start to finish"],
  ["pg-lane-session", "Lane name", "Client or group sessions"],
  ["pg-lane-script", "Lane name", "From a script"],
  ["pg-lane-kit", "Lane name", "Reel Kit"],
  ["pg-any-time", "Label beside the style box", "Reel Kit, any time"],
  ["pg-as-it-is", "Third branch after “Choose how to edit it”", "As it is"],
  ["pg-no-edit", "…its box", "No edit"],
  ["pg-also", "Before a prompt's other wordings", "Also:"],
  ["pg-back", "Link under each step", "Back to the flowchart"],
  ["pg-not-here", "Last section's heading", "What Studio doesn't do"]
] });
groups.push({ id: "steps", title: "The steps", note: "Each step's title and line, as the flowchart and the page show them.", items: STEPS.flatMap((s) => [
  [`step-${s.id}-title`, `Step: ${s.id} (title)`, s.title],
  [`step-${s.id}-line`, `Step: ${s.id} (line)`, s.line]
]) });
groups.push({ id: "prompts", title: "The prompts", note: "What she can say (as her skill words it, so it can't change here), and the one line about it that she reads on cards and the page. Change only the line, unless a wording is wrong.", items: PROMPTS.map((p) => [
  `p-${slug(p.say)}`,
  `“${p.say}”${p.also.length ? ` · also “${p.also.join("”, “")}”` : ""}${p.card ? "" : " · page only (needs her own words)"}${p.reelKit ? " · Reel Kit" : ""}`,
  p.does
]) });
groups.push({ id: "not-here", title: "What Studio doesn't do", note: "Said word for word when she asks for one of these. The first six are the approved design's; the seventh is new: it catches anything that isn't about her videos.", items: NOT_HERE.map((n) => [
  `nh-${n.key}`, `When she asks: ${n.asks.join(", ")}`, n.line
]) });

const questions = [
  ["q-examples", "Examples for placeholders", "The design said a prompt with a placeholder (“Call it <title>”, “It's Hormozi, not Hormozy”) shows an example on the page. None are there yet, since they'd be words you haven't approved. Write any you want, one per line as: prompt → example. Leave it empty to show them as they are."],
  ["q-archive", "One reply for archiving", "Her skill already answers archiving with “That isn't ready yet; ask Jason.” The list's delete line says “That isn't ready yet. Ask Jason.” Which wording should both use?"],
  ["q-elsewhere", "The catch-all line", "Her chat says the new seventh line straight away when an ask is plainly not about her videos. For an ask that might be about a video, it asks her one question first. Is that right, or should it always ask first?"]
];

const item = ([id, label, words]) => `<li class="item" data-id="${esc(id)}">
<p class="label">${esc(label)}</p>
<p class="words">${esc(words)}</p>
<label class="change"><span>Change to (leave empty to keep)</span><textarea rows="1" data-id="${esc(id)}" data-was="${esc(words)}"></textarea></label>
<p class="state" aria-live="polite"></p>
</li>`;

const count = groups.reduce((n, g) => n + g.items.length, 0);
const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Prompt guide: the words</title>
<meta name="claude:search" content="A review sheet listing every line a person reads in a chat help feature: card questions, step names, prompt descriptions and refusal lines. Each line has a box to write a change, saved as you type, and a button to approve the rest. It looks like a printed proof sheet with marginal notes.">
<link rel="preconnect" href="https://fonts.googleapis.com"><link href="https://fonts.googleapis.com/css2?family=Josefin+Sans:wght@400;600;700&display=swap" rel="stylesheet">
<style>
/* VOICE: a quiet proof sheet, calm and exact.
   IDEA: a printer's proof with a margin for corrections.
   PICTURE: the lines themselves, set large, each with its correction box.
   COLOUR and TYPE: BRIMM navy on mist and smoke, sand rules; Josefin Sans.
   LAYOUT: one column, section links on top, a sticky tally with Done. */
:root{color-scheme:light dark;--bg:light-dark(#F8F7F5,#151d29);--card:light-dark(#FFFFFF,#1F2D42);--ink:light-dark(#1F2D42,#F8F7F5);--quiet:light-dark(#5C6D7E,#CED3D6);--rule:light-dark(#C1AD97,#5C6D7E);--band:light-dark(#E8E3DA,#1a2433);--mark:light-dark(#8A7358,#CEBEAC)}
:root[data-theme=light]{color-scheme:light}:root[data-theme=dark]{color-scheme:dark}
*{box-sizing:border-box;min-width:0}
body{margin:0;background:var(--bg);color:var(--ink);font:17px/1.55 "Josefin Sans",-apple-system,sans-serif;overflow-x:clip}
header{background:var(--band);padding:clamp(28px,4vw,56px) max(5vw,16px) 24px}
h1{font-size:clamp(32px,5vw,46px);line-height:1.05;margin:0 0 10px;text-wrap:balance}
h2{font-size:26px;line-height:1.15;margin:0 0 6px}
.lede{max-width:66ch;margin:0}
nav.scroll{display:flex;gap:18px;overflow-x:auto;padding:14px max(5vw,16px);border-bottom:1px solid var(--rule);background:var(--bg)}
nav a{flex:none;color:var(--ink);font-weight:600;text-decoration:none;border-bottom:2px solid transparent;padding:6px 0}
nav a:hover,nav a:focus-visible{border-color:var(--rule)}
main{max-width:860px;margin:0 auto;padding:8px max(5vw,16px) 120px}
section{padding-top:36px}
.note{color:var(--quiet);margin:0 0 14px;max-width:66ch}
ol{list-style:none;margin:0;padding:0}
.item{background:var(--card);border-top:1px solid var(--rule);padding:16px 18px}
.label{margin:0;color:var(--quiet);font-size:14px}
.words{margin:4px 0 10px;font-size:19px;font-weight:600;overflow-wrap:anywhere}
.change span{display:block;font-size:13px;color:var(--quiet)}
textarea{width:100%;font:16px/1.4 inherit;font-family:inherit;color:var(--ink);background:var(--bg);border:1px solid var(--rule);border-radius:6px;padding:10px;resize:vertical;min-height:44px}
textarea:focus-visible{outline:2px solid var(--mark);outline-offset:1px}
.item.changed{box-shadow:inset 4px 0 0 var(--mark)}
.state{margin:4px 0 0;font-size:13px;color:var(--quiet);min-height:1em}
.bar{position:sticky;bottom:0;background:var(--band);border-top:1px solid var(--rule);padding:12px max(5vw,16px);display:flex;flex-wrap:wrap;gap:12px;align-items:center;justify-content:space-between}
.bar p{margin:0}
button{font:600 16px "Josefin Sans",-apple-system,sans-serif;min-height:44px;padding:0 20px;border-radius:6px;border:0;background:var(--ink);color:var(--bg);cursor:pointer}
button:focus-visible{outline:2px solid var(--mark);outline-offset:2px}
button:disabled{opacity:.5;cursor:default}
.offline{background:var(--card);border:1px solid var(--rule);padding:12px 16px;margin:16px 0 0}
@media (prefers-reduced-motion:no-preference){.item{transition:box-shadow .2s}}
</style></head><body>
<header><h1>Prompt guide: the words Sallie reads</h1>
<p class="lede">Every line on her prompt cards, the guide page and the replies, ${count} in all, plus three questions. Write a change only where you want one; it saves as you type. When you've been through them, press Done: every line you left empty is approved as written.</p>
<p class="offline" id="offline" hidden>Saving isn't available in this view. Open the page on claude.ai, signed in, to save your changes.</p></header>
<nav class="scroll">${groups.map((g) => `<a href="#${g.id}">${esc(g.title)}</a>`).join("")}<a href="#questions">Three questions</a></nav>
<main>
${groups.map((g) => `<section id="${g.id}"><h2>${esc(g.title)}</h2>${g.note ? `<p class="note">${esc(g.note)}</p>` : ""}<ol>${g.items.map(item).join("")}</ol></section>`).join("\n")}
<section id="questions"><h2>Three questions</h2><p class="note">Your answers go in the boxes.</p><ol>${questions.map(([id, label, words]) => item([id, label, words]).replace("Change to (leave empty to keep)", "Your answer")).join("")}</ol></section>
</main>
<div class="bar"><p id="tally">Nothing changed yet.</p><button id="done" type="button" disabled>Done: approve the rest</button></div>
<script>
{
  const boxes = [...document.querySelectorAll("textarea")];
  const tally = document.getElementById("tally");
  const doneBtn = document.getElementById("done");
  let db = null;
  const timers = {};
  const show = () => {
    const n = boxes.filter((b) => b.value.trim()).length;
    tally.textContent = n ? n + (n === 1 ? " change or answer saved." : " changes or answers saved.") : "Nothing changed yet.";
  };
  const mark = (b) => b.closest(".item").classList.toggle("changed", !!b.value.trim());
  const save = (b) => {
    const id = b.dataset.id, st = b.closest(".item").querySelector(".state");
    if (!db) { st.textContent = "Not saved: saving isn't available here."; return; }
    clearTimeout(timers[id]);
    timers[id] = setTimeout(async () => {
      st.textContent = "Saving…";
      try {
        const text = b.value.trim();
        if (text) await db.doc("changes/" + id).set({ text, was: b.dataset.was, at: new Date().toString() });
        else await db.doc("changes/" + id).delete();
        st.textContent = text ? "Saved." : "Kept as written.";
      } catch (e) { st.textContent = "Not saved. Try again in a moment."; }
    }, 700);
  };
  for (const b of boxes) b.addEventListener("input", () => { mark(b); show(); save(b); });
  doneBtn.addEventListener("click", async () => {
    if (!db) return;
    doneBtn.disabled = true;
    try {
      await db.doc("status/review").set({ done: true, at: new Date().toString(), changes: boxes.filter((b) => b.value.trim()).length });
      doneBtn.textContent = "Done. Tell Claude in chat.";
    } catch (e) { doneBtn.disabled = false; doneBtn.textContent = "Not saved. Try Done again."; }
  });
  const wait = setTimeout(() => { if (!db) document.getElementById("offline").hidden = false; }, 10000);
  window.claude && window.claude.use && window.claude.use("db").then(async (got) => {
    if (!got) { clearTimeout(wait); document.getElementById("offline").hidden = false; return; }
    db = got;
    try {
      const snap = await db.collection("changes").get();
      for (const d of snap.docs) {
        const b = boxes.find((x) => x.dataset.id === d.id);
        const v = d.data();
        if (b && v && typeof v.text === "string") { b.value = v.text; mark(b); }
      }
      const st = await db.doc("status/review").get();
      if (st.exists && st.data().done) doneBtn.textContent = "Done before. Press again after more changes.";
    } catch (e) {}
    clearTimeout(wait);
    doneBtn.disabled = false;
    show();
  });
}
</script>
</body></html>
`;
writeFileSync(out, html);
console.log(`wrote ${out}: ${count} lines, ${questions.length} questions`);
