# Prompt cards, and what matches no row

Read this when she asks for help or what she can say, says she's stuck, asks for the guide, asks how to do something, or says something no row of SKILL.md takes. Run BRIMM Video Studio's commands as SKILL.md says. Never word a card yourself: ask only the cards Studio prints, word for word. Never name a command, a path or a client to her: say what was done, in plain words.

## Help, and the guide

- "Help", "I'm stuck", "What can I say?": run `prompts`, and ask the card it prints after `Prompt card:` on one `AskUserQuestion`, word for word.
- A prompt she taps is her saying it: do what its row in SKILL.md says.
- "Show me the guide", tapped or said: run `prompts page`; say its first line as given, then Read the file its For Claude line names, whole, and publish with the Artifact tool exactly the input that line gives, nothing added or changed; never share the page. If the publish fails, run `prompts page local` and say its line.
- A question how to do something ("How do I…?", "What do I do to…?", "How does … work?") is not her saying she has a new video: run `prompts how "<step>"` with the step it asks about (`prompts how` lists them), say its first two lines as given, then publish the page its For Claude line gives as for "Show me the guide", and ask the card it prints, word for word. If that publish fails, run `prompts how "<step>" local` with the same step, which opens the guide in her browser at that step, and say its line before the card.

## What matches no row, in this order

1. If it is something Studio never does (run `prompts not` to see the list), run `prompts not "<key>"` with its key, and say the line it prints as given, nothing more.{{PASS_OVER}}
2. If it is close to one to three prompts, run `prompts like "<say>"` with those prompts (up to three), each exactly as SKILL.md quotes it, and ask the card it prints, word for word. "None of these", or a prompt it refuses, goes on to 3.
3. Otherwise, ask her in one plain sentence what she's trying to get done. If it is her video's next step, or one after it on its way, lead her there one step at a time: run `prompts "<video>"` and ask its card, and after each step run it again for the next. If it is on another route (a Reel, a plan from a script, a correction), run `prompts like "<say>"` with that route's first prompts and ask its card. {{ELSEWHERE}}
