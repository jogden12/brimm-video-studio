// A stand-in for the app's window, for the commands that show a page beside her chat: it answers each asking (chat-page.json) as the
// host would once the window has shown the page, or has failed to, so that the command's wait ends.
import { answerPage, readShow } from "../chat-page.js";

export function standInWindow(t, home, { shown = true } = {}) {
  const asked = [];
  const timer = setInterval(() => {
    const show = readShow(home);
    if (!show || asked.some((a) => a.at === show.at && a.page === show.page)) return;
    asked.push(show);
    answerPage(home, { chat: show.chat, at: show.at, shown });
  }, 10);
  t.after(() => clearInterval(timer));
  return asked;
}
