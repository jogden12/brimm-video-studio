# A failed Reel Kit edit reaches Sallie: a banner (design, 2026-12-03)

## Why

On 3 December RK7, the first real hi-fi edit, stopped at its first step ("Not logged in") and nothing told Sallie. Her chat had said only that
the part was in the queue. The failure showed in `reelkit status` and the guide, which she reads only when she asks. PR #86 fixed that cause,
and its body left this gap for Jason. A failed edit must reach her without her asking.

## Approaches

1. **A banner when a job ends badly** (picked by Jason, 3 December: "Banner (option 1)"). The detached half posts one Mac notification
   through Studio's existing `banner` (`unedited.js`, osascript, titled with Studio's name), as the import and the reading already do. It
   catches a failure at any step, hours later too. Its weakness: it is hidden while Script Editor's notifications are off (`gotchas.md`), and
   it can be missed while she is away.
2. **Her next Studio command says it first.** She can't miss it, but she sees it only on her next ask, and it touches every command's output.
   Not built. It can be added on top if a banner proves not to be enough.
3. **`reelkit start` waits briefly for intake.** It would have caught RK7. But a queued job may wait hours for the Mac's lock, later steps'
   failures stay silent, and she waits on every start. Dropped.

## Design

- **Where:** `reel-kit-commands.js`, at the end of the detached half's three runners, `startNow`, `editNow` (revise, finalize, resume) and
  `renderNow`, after the end line each already logs. Posted through `ctx.deps.notify`, else `unedited.js` `banner`: a test gives a stand-in,
  and no test shows a real banner.
- **When:** an edit job whose end is `failed` or `stopped`, other than the ends where this run never took the job: `running` (another run
  has it), `opened` (it is the app's now) and `job` (a resume of another job). A render whose end is not `ok`, other than `RENDER_SAY.busy`
  (another render of it runs). A run stopped by a signal (Mac shutdown or logout, her stop) never gets there: `runJob` and the render end the
  process by that signal first (`detached.js` `endBy`). Nothing is posted for a job that ends at its storyboard, ready or rendered.
- **Words** (new `EDIT_SAY` lines, in her words, with no path, code or command):
  - edit: `Reel Kit couldn't finish its edit of Reel 2 of "<title>". Say "how are the Reel Kit edits going?" to see why.`
  - render: `Reel Kit couldn't render Reel 2 of "<title>". Say "how are the Reel Kit edits going?" to see why.`
  - The part is "the main video" or "Reel <n>". The title is the record's `name.text`, read again through the gate at the end. If the gate
    refuses the episode by then (corrected to a session, say), the banner names no video: `A Reel Kit edit on this Mac couldn't be finished: ask Jason.`
- **What stays the same:** `reelkit status`, the guide (`guide.js`) and its words, which brimm-operations' guide quotes. The banner posts
  only on the Mac it runs on, with nothing sent anywhere. A session never gets a Reel Kit edit (the gate), so no client name can appear.
  A banner that can't be shown changes nothing else.

## Left out

- Her style job (`reelkit --now style …`) ending badly: not an edit; its own follow-up if Jason wants it.
- Option 2, which can be added on top later.

## Tests (failing first)

Through `reelkitCommand(… "--now" …)`, with stand-in `notify` and the worker's stand-in claude, as the existing Reel Kit command tests do:
a start that fails at intake posts the edit line with the part and title; a start that ends at its storyboard posts nothing; a revise that
ends stopped posts it; a run that finds another at work (`running`) posts nothing; a failed render posts the render line; a busy render posts
nothing; an episode the gate refuses at the end posts the line with no title.
