#!/bin/sh
# Claude Code runs this before every tool call in Sallie's folder for Claude, as /bin/sh guard.sh "<node>" "<her folder>": it
# runs the guard with the node the installer found. Her chat in the app adds the folder its skill is in as a third word
# (chat-lock.js). dirname is named in full, so that no program on PATH by that name says which guard is run. If node cannot run,
# or the guard fails, the call is blocked: exit 2.
"$1" "$(/usr/bin/dirname "$0")/guard.mjs" "$1" "$2" "$3" || { echo "BRIMM Video Studio's guard could not check this. Ask Jason." >&2; exit 2; }
