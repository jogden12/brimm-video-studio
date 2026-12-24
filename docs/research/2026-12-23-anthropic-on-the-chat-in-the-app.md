# Anthropic's answer on the chat in the app (L5)

Jason wrote to support@anthropic.com on 23 Dec 2026 and had this reply the same day. It names no person, and restates published terms, so it may be automated. Its question described a private in-house Mac app that starts the unmodified `claude` program with `claude -p` and stream-json, signed in by Sallie herself with her own Team seat.

**What it says**
- The program must be installed and run as published. No built-in sign-in method may be removed, disabled or restricted.
- The policy does not prevent an end user from signing in to the unmodified program with their own Claude subscription. Team accounts can sign in.
- Sign-in must finish through Anthropic's own flow. An app may not collect, store or pass on claude.ai credentials or session tokens.
- Third-party developers may not offer claude.ai login in their own apps, or route requests through plan credentials for their users.
- On question 1 (Team seat or API key): the description "matches the conditions above for an end user signing in with her own subscription."

**What it does not settle**
- Whether a chat the app draws is treated differently from the program's own terminal screen: "I can't give you a definitive written answer".
- Whether the app may turn off her connectors and plugins, or start `claude auth login`: "The terms I have don't address these specifically."
- It "can't offer a definitive written confirmation" on those points, and could not pass the question on.

**What the design takes from it**
- The program is never changed. The app never sees, keeps or passes on a sign-in, and removes or blocks no sign-in method.
- She signs in through Anthropic's own page.
