#!/bin/zsh
# Releases BRIMM Video Studio.app with one command (Phase 1): from a clean worktree of a commit of origin/main, under the builds folder,
# it runs that commit's tests, checks the vendored programs, works out the next build number, builds and signs, notarizes, checks the
# zip, writes the appcast, publishes and records the release, stopping at the first step that fails and saying which. Run on the Mac
# Studio:
#   zsh tool/studio-app/ship.sh --version <v> [--commit <40 hex>] [--without-design-check] [--print] [--builds <folder>]
#                               [--releases <folder>] [--vendor <folder>] [--sparkle <archive>] [--step-limit <step>=<seconds>]…
#   --version     the release's version, like 1.0.5. The run's folder is <builds>/release-<version>.
#   --commit      releases that commit of origin/main's history in place of origin/main itself, which is how a bad release is undone.
#                 The commit must have a ship.sh of its own and a tool/deleted-note.js (code from before Delete from Dropbox… would put a
#                 deleted recording back), its app must know the laptops' launch words, its
#                 storyboard-opening.js every kind of page a Mac's storyboards.json may hold (ship.js PAGE_KINDS), and its Reel Kit
#                 starting style must be in step with the design file this Mac's settings name (design-sync.js check), as every
#                 release's commit must, unless --without-design-check is given. Whatever the commit, the copy started must be
#                 origin/main's: step 1 checks its ship.js against origin/main's.
#   --without-design-check  skips step 1's check of the commit's Reel Kit starting style against the design file, only on Jason's
#                 own word in chat: when this Mac cannot read the design file, or when an undo's good commit has a starting style
#                 from before the design file changed. The run says that the style was not checked.
#   --print       says the ten steps and does nothing: it reads no file, starts no program and makes no folder.
#   --builds      where each run's folder is kept (by default ~/BRIMM Video Work/App builds).
#   --releases    the releases folder kept from one release to the next (by default ~/BRIMM Video Work/App releases).
#   --vendor      the sealed vendored programs (by default /Users/Shared/brimm-studio-vendor/vendor).
#   --sparkle     Sparkle's pinned archive (by default ~/Library/Caches/brimm-studio-app/sparkle/Sparkle-2.10.1.tar.xz).
#   --step-limit  gives step <step> (1 to 10, or 11 for a promotion) a limit of <seconds> in place of its own; it may be said more
#                 than once.
# Step 4 holds the release to get-studio.sh's lowest build, and step 9 puts get-studio.sh at the address its SHA-256 names, before the
# appcast, when it is not there already. The run prints the lines to paste just before its last.
# A published build is promoted to the proven Macs with:
#   zsh tool/studio-app/ship.sh --promote <build> [--now] [--without-canary] [--lock-checked] [--print] [--releases <folder>]
#                               [--builds <folder>] [--step-limit 11=<seconds>]
#   --promote         promotes that build, only on Jason's own word in chat: once its gates pass, its appcast item loses its beta tag,
#                     the appcast is put and read back, and shipped.json records it. A promotion whose put landed but which did not
#                     finish is run again with the same command while the promoted appcast is not yet moved over the releases
#                     folder's appcast: it finds the live feed promoted already, puts nothing and records it. Once it is moved, the
#                     run prints the record command (ship.js promoted …) to paste, which is the way.
#                     It runs from the copy it is started from, builds nothing and makes no worktree; its run's folder is
#                     <builds>/promote-<build>, and each command has 300 seconds.
#   --now             promotes it before the day after it was published is out, only on Jason's own word in chat.
#   --without-canary  promotes it without asking whether an early Mac has proved it, only on Jason's own word in chat.
#   --lock-checked    promotes it although it changes the lock's files, once Jason has done the by-hand pass on the MacBook, only on
#                     Jason's own word in chat.
#   --print           says the promotion's steps and does nothing.
# A refusal is the reason the build may not be promoted, and ends with 1. A release and a promotion share one lock in the releases
# folder, so that they never change it at once: a run that finds another holding it ends with 1 and changes nothing. cf's own exit code is
# never taken as the truth about a put of appcast.xml, since cf can fail, or run out of time, after the object has landed: the live feed
# read back is.
# Each step has a time limit, since a question on the Mac Studio's screen, such as macOS asking whether a program may use the keychain,
# would hold it for ever with nobody there. Claude runs it only on Jason's yes for that release; --print changes nothing.
# Step 1 is run by the copy that was started. It makes the worktree at the commit, then starts the worktree's own ship.sh with
# --in-worktree <commit>, which runs steps 2 to 10 from there, removes the worktree once that copy has ended with 0, and ends with
# what that copy ends with. --in-worktree is passed only by
# ship.sh itself. The script ends with 0 when the release is published or --print said it, 1 when a step stops it, and 2 for a call it
# does not take. Programs are named bare, so a test can put a stand-in first on PATH.
set -u
here=${0:A:h}
repo=${here:h:h}
source $here/common.zsh

feed=https://updates.thebrimminsights.com/appcast.xml
# The last line of a release that ends well, said by the copy that was started, whatever commit was released, and of a promotion: each
# changed the releases folder, whose copy kept with the Mac Studio's backups is refreshed after every change to it.
backup_now="Refresh the releases folder's backup now."

# The ten steps: each one's name and its limit in seconds.
names=() limit=()
for n name seconds in \
  1 "a clean source" 600 \
  2 "the tests" 1200 \
  3 "the vendored programs" 300 \
  4 "the number" 300 \
  5 "build and sign" 2700 \
  6 "notarize" 2700 \
  7 "the zip's checks" 900 \
  8 "the appcast" 900 \
  9 "publish" 3600 \
  10 "the record" 120 \
  11 "promote" 300; do
  names[n]=$name
  limit[n]=$seconds
done
# A promotion's commands are held to the limit of step 11, the one named promote.
promote_step=11
# What --print says of a step besides its name: step 1 holds Reel Kit's starting style to the design file.
print_note=()
print_note[1]=", with Reel Kit's starting style checked against the design file (design-sync.js check, unless --without-design-check is given)"

usage() {
  say "Say the version to release: --version <v> [--commit <40 hex>] [--without-design-check] [--print] [--builds <folder>] [--releases <folder>] [--vendor <folder>] [--sparkle <archive>] [--step-limit <step>=<seconds>]…"
  say "Or the build to promote: --promote <build> [--now] [--without-canary] [--lock-checked] [--print] [--releases <folder>] [--builds <folder>]"
  exit 2
}

stopped() { print -r -- "The release stopped at step $1, ${names[$1]}." }
timed_out() {
  print -r -- "Step $1, ${names[$1]}, ran out of time. A question may be waiting on the Mac Studio's screen, such as macOS asking whether a program may use the keychain. Nothing more was done."
}
# Says why, then that the release stopped at that step, and ends with 1.
stop_at() {
  say "$2"
  stop "$(stopped $1)"
}

version= commit= in_worktree= promote=
builds="$HOME/BRIMM Video Work/App builds"
releases="$HOME/BRIMM Video Work/App releases"
vendor=/Users/Shared/brimm-studio-vendor/vendor
sparkle="$HOME/Library/Caches/brimm-studio-app/sparkle/Sparkle-2.10.1.tar.xz"
want_print=0
passed=()
# The promotion's flags, in the order shipped.json records them.
flags=()
want_now=0 without_canary=0 lock_checked=0
# A release's one flag on Jason's word: step 1 does not check Reel Kit's starting style against the design file.
without_design_check=0
while (( $# )); do
  case $1 in
    --version|--commit|--builds|--releases|--vendor|--sparkle|--step-limit|--in-worktree|--promote)
      (( $# >= 2 )) || usage
      case $1 in
        --version) version=$2 ;;
        --commit) commit=$2 ;;
        --promote) promote=$2 ;;
        --builds) builds=$2 ;;
        --releases) releases=$2 ;;
        --vendor) vendor=$2 ;;
        --sparkle) sparkle=$2 ;;
        --in-worktree) in_worktree=$2 ;;
        --step-limit)
          [[ $2 =~ '^([1-9]|1[01])=([1-9][0-9]*)$' ]] || usage
          limit[${2%%=*}]=${2#*=}
          passed+=(--step-limit "$2") ;;
      esac
      shift 2 ;;
    --print) want_print=1; shift ;;
    --now) want_now=1; shift ;;
    --without-canary) without_canary=1; shift ;;
    --lock-checked) lock_checked=1; shift ;;
    --without-design-check) without_design_check=1; shift ;;
    *) usage ;;
  esac
done
(( want_now )) && flags+=(now)
(( without_canary )) && flags+=(without-canary)
(( lock_checked )) && flags+=(lock-checked)
if [[ -n $promote ]]; then
  # A promotion releases nothing, so it takes no version and no commit, and the build is a whole number above 0.
  [[ -z $version && -z $commit && -z $in_worktree ]] || usage
  # A promotion builds nothing, so there is no design check to skip.
  (( without_design_check )) && usage
  [[ $promote =~ '^[1-9][0-9]*$' ]] || usage
else
  # The promotion's flags are taken only with --promote.
  (( ${#flags} == 0 )) || usage
  # The version is one build.js's VERSION takes, so that it names one folder under the builds folder, and one a Mac's status can
  # carry (health-status.js APP_VERSION), so that Studio Check can say the Mac is on it.
  [[ $version =~ '^[0-9]{1,6}\.[0-9]{1,6}\.[0-9]{1,6}(-(alpha|beta|rc)\.[0-9]{1,6})?$' ]] || usage
  [[ -z $commit || $commit =~ '^[0-9a-f]{40}$' ]] || usage
  [[ -z $in_worktree || $in_worktree =~ '^[0-9a-f]{40}$' ]] || usage
fi

if (( want_print )) && [[ -n $promote ]]; then
  for line in \
    "ship.js release: build $promote's commit and when it was published, from shipped.json" \
    "git fetch origin main" \
    "ship.js last-promoted, and git diff --no-renames --name-only from that build's commit to build $promote's" \
    "the canary: fleet.js canary, unless --without-canary is given" \
    "ship.js verdict, with the flags given" \
    "ship.js promote: the appcast with build $promote's beta tag taken off, written to appcast.xml.promoting" \
    "curl the live feed once: when it is appcast.xml, cf r2 objects put appcast.xml from appcast.xml.promoting and curl the live feed back, which must be the promoted appcast; when it is appcast.xml.promoting already, nothing is put" \
    "appcast.xml.promoting moved over appcast.xml" \
    "curl the live feed, which must come back the same as appcast.xml" \
    "ship.js promoted: the promotion recorded in shipped.json, at the time taken before the put"; do
    say "  $line, at most ${limit[promote_step]} seconds a command"
  done
  say "Nothing was done."
  exit 0
fi
if (( want_print )); then
  (( without_design_check )) &&
    print_note[1]=", with Reel Kit's starting style not checked against the design file (--without-design-check)"
  for (( n = 1; n <= 10; n++ )); do say "  $n. ${names[n]}${print_note[n]-}, at most ${limit[n]} seconds a command"; done
  say "Nothing was done."
  exit 0
fi

builds=${builds:A} releases=${releases:A} vendor=${vendor:A} sparkle=${sparkle:A}
if [[ -n $promote ]]; then
  run=$builds/promote-$promote
else
  run=$builds/release-$version
fi
# Only ship.sh passes --in-worktree, and only to the copy in its run's worktree, whose commit commit.txt names.
if [[ -n $in_worktree ]]; then
  # The right-hand sides are quoted, so that neither is ever read as a pattern, whatever options are set.
  [[ $repo == "$run/source" && -f $run/commit.txt && $(<$run/commit.txt) == "$in_worktree" ]] || usage
fi

refuse_watched "$builds" "$releases"
mkdir -p "$run" || stop "$run could not be made."

# The one lock a release and a promotion share, so that two runs never change the releases folder or shipped.json at once (a
# promotion may be started by a scheduled task with nobody watching): a link in the releases folder whose target is the process id of
# the run that holds it. take_lock ends with 1, holder set to that id, while a live run holds it, takes over a lock whose run has ended,
# and ends with 2 when the lock cannot be taken though no live run holds it (a releases folder that cannot be written, say). The caller
# lets it go when this run ends with `trap let_go EXIT`, at the top level, since zsh runs an EXIT trap set inside a function when that
# function returns; a promotion's let_go also takes away appcast.xml.promoting while drop_promoting is set. A release takes the lock
# before step 4, so the releases folder holds it before step 8 and put_back leaves it where it is. Both say first, before the lock, a
# releases folder that is not a folder ($no_folder).
lock=$releases/.ship-lock
holder=
no_folder="There is no releases folder at $releases."
take_lock() {
  if ! ln -s $$ "$lock" 2>/dev/null; then
    [[ -L $lock || -e $lock ]] || return 2
    holder=$(readlink "$lock" 2>/dev/null)
    [[ $holder =~ '^[0-9]+$' ]] && kill -0 $holder 2>/dev/null && return 1
    if [[ -n $holder ]]; then
      say "An earlier run left its lock in $releases, and its process $holder has ended, so this run takes the lock over."
    else
      say "An earlier run left its lock in $releases, and no process holds it, so this run takes the lock over."
    fi
    rm -f -- "$lock"
    ln -s $$ "$lock" 2>/dev/null || return 2
  fi
  [[ $(readlink "$lock" 2>/dev/null) == "$$" ]] || return 2
}
# The sentence for a lock take_lock did not take, it having ended with $1, when what that stops is $2 ("nothing was built", say).
lock_said() {
  if (( $1 == 1 )); then
    print -r -- "Another release or promotion is using $releases (process $holder), so $2. Its lock is $lock, which may be removed by hand when no release or promotion is running."
  else
    print -r -- "The lock $lock could not be taken, though no running release or promotion holds it, so $2."
  fi
}
let_go() {
  (( ${drop_promoting:-0} )) && rm -f -- "${promoting:-}"
  [[ $(readlink "$lock" 2>/dev/null) == "$$" ]] && rm -f -- "$lock"
}

# Ends the run stopped by a signal (Control-C, or TERM when its background task is stopped) at step $2, with $1, as a time-out there
# would: while the releases folder is being changed (steps 8 and 9, putting_back set), it puts the folder back first and says so, or
# that it could not; once the appcast is put, it says how to record the build by hand (timeout_note), a promotion's too, and the step
# it stopped at, as a time-out does at every step. Further INT and TERM are ignored
# from here, so that nothing stops the putting back half way. put_back sets putting_back to 0 as it starts, so it never runs twice. A
# stop no trap sees (SIGKILL, power loss, and the SIGKILL that follows a stopped background task's TERM about a second and a half later,
# which may cut the putting back short: so a running release's task is never stopped, tool/studio-app/README.md) leaves the run's folder holding appcast.kept.xml and releases-before.txt, from which the
# documents say how to put the releases folder back, and a run again of the same command gives the record command when the live feed
# holds this run's build and shipped.json does not.
signalled() {
  trap '' INT TERM
  local code=$1 at=$2
  if (( ${putting_back:-0} )); then
    if put_back; then
      say "The run was stopped, so the releases folder was put back as it was before this run."
    else
      say "$not_put_back"
    fi
    say "$(stopped $at)"
  elif [[ -n ${timeout_note:-} ]]; then
    say "$timeout_note"
    say "$(stopped $at)"
  fi
  exit $code
}

# Runs one external command, held to step $1's limit, and gives its exit code. When the limit runs out it stops the command and the
# run, saying that a question may be waiting. The watchdog writes nothing to the run's stdout and keeps no sleep holding it, so a caller
# never waits out the limit after the command has ended. The command is started in a process group of its own (perl's setpgrp, since
# zsh has no job control without a terminal), and the limit stops the whole group: node --test's runner starts a process for each test
# file, and a build script's codesign may be the one waiting on the keychain, and any of them left running would keep the run's stdout
# open, so that a caller reading it through a pipe would wait as long as the question did. Should the run itself be stopped (Control-C,
# or TERM when its background task is stopped), the group is stopped with it, and the run ends as signalled says; a stopped task's
# SIGKILL, which follows its TERM, is a stop no trap sees (signalled's comment).
limited() {
  setopt local_options local_traps
  local step=$1; shift
  rm -f $run/timed-out
  /usr/bin/perl -e 'setpgrp(0, 0); exec { $ARGV[0] } @ARGV or do { print STDERR "$ARGV[0]: $!\n"; exit 127 }' -- "$@" &
  local pid=$!
  { trap 'kill $nap 2>/dev/null; exit 0' TERM
    sleep ${limit[$step]} & nap=$!; wait $nap
    : > $run/timed-out; kill -TERM -- -$pid 2>/dev/null || kill -TERM $pid 2>/dev/null } >/dev/null 2>&1 </dev/null &
  local dog=$!
  # The command's group is stopped and waited for before signalled puts anything back, so that nothing of it writes there afterwards.
  trap "kill -TERM -- -$pid $dog 2>/dev/null; wait $pid 2>/dev/null; signalled 130 $step" INT
  trap "kill -TERM -- -$pid $dog 2>/dev/null; wait $pid 2>/dev/null; signalled 143 $step" TERM
  wait $pid; local code=$?
  kill -TERM $dog 2>/dev/null; wait $dog 2>/dev/null
  if [[ -e $run/timed-out ]]; then
    # With soft_limit set, a limit that runs out is the command's failure, for the caller to say, and the run goes on.
    (( ${soft_limit:-0} )) && return 124
    # A limit that runs out while the releases folder is being changed (steps 8 and 9) puts it back first, as any other failure there
    # does, and says so in undo_at's words when it could not.
    local back=1
    (( ${putting_back:-0} )) && { put_back || back=0 }
    # Once the appcast is put, what the person must do by hand is said before the time-out, as any other failure there says it.
    [[ -n ${timeout_note:-} ]] && say "$timeout_note"
    say "$(timed_out $step)"
    (( back )) || say "$not_put_back"
    stop "$(stopped $step)"
  fi
  return $code
}

# The promotion: the gates in the design's order, the one-line edit of the appcast, the put, the read back and the record. It runs from
# this copy, builds nothing and makes no worktree.
if [[ -n $promote ]]; then
  n=$promote
  shipped=$releases/shipped.json
  appcast=$releases/appcast.xml
  promoting=$appcast.promoting
  # Runs a command held to the promotion's limit with its stdout written to the file $1, so that the run's own words never go there.
  promote_into() {
    local file=$1; shift
    limited $promote_step /bin/sh -c 'exec "$@" > "$0"' "$file" "$@"
  }
  # Says what ship.js wrote to the file $1, its refusal, and ends with 1. When it wrote nothing, or ended with $2 other than 1, which
  # is not a refusal, the run says so in its own words: $3, or that the build was not promoted.
  refused() {
    [[ -s $1 ]] && say "$(<$1)"
    [[ -s $1 && $2 == 1 ]] || say "${3:-ship.js could not be asked, so build $n was not promoted.}"
    exit 1
  }

  [[ -d $releases ]] || stop "$no_folder"
  take_lock || stop "$(lock_said $? "build $n was not promoted")"
  trap let_go EXIT
  # A promoted appcast an earlier promotion left is taken away.
  rm -f -- "$promoting"

  # The build's commit and when it was published.
  promote_into $run/release.txt node $here/ship.js release "$shipped" $n || refused $run/release.txt $?
  line=$(<$run/release.txt)
  c=${line%%$'\t'*} published=${line#*$'\t'}

  # The files changed since the last promoted build's commit, which the verdict reads for the lock's files. With no build promoted
  # before, the verdict is given - in their place. Renames are turned off, so that a file moved or renamed out of the lock is listed
  # under its old name as well as its new one, and paths are not quoted, so that each line is the path as it is.
  limited $promote_step git -C "$repo" fetch origin main || stop "origin/main could not be fetched, so build $n was not promoted."
  promote_into $run/last-promoted.txt node $here/ship.js last-promoted "$shipped" || refused $run/last-promoted.txt $?
  base=$(<$run/last-promoted.txt)
  changed=-
  rm -f $run/changed.txt
  if [[ -n $base ]]; then
    promote_into $run/changed.txt git -C "$repo" -c core.quotePath=false diff --no-renames --name-only "$base" "$c" ||
      stop "The files changed since the last promoted build could not be listed, so build $n was not promoted."
    changed=$run/changed.txt
  fi

  # The canary: whether an early Mac has proved the build. fleet.js ends with 0 when one has, and with 1, the reason on its stdout, when
  # none has; anything else, or no fleet.js beside this script, is counted as not proved. Only --without-canary leaves it unasked.
  canary=none canary_said=-
  rm -f $run/canary.txt
  if (( ! without_canary )); then
    if [[ -f $here/fleet.js ]]; then
      promote_into $run/canary.txt node "$here/fleet.js" canary --build $n --commit "$c" --published "$published" --releases "$releases"
      asked=$?
    else
      asked=2
    fi
    case $asked in
      0) canary=ok ;;
      1) canary=no canary_said=$run/canary.txt ;;
      *) print -r -- "fleet.js could not be asked." > $run/canary.txt; canary=no canary_said=$run/canary.txt ;;
    esac
  fi

  # The verdict: a refusal is its sentence, and ends with 1.
  promote_into $run/verdict.txt node $here/ship.js verdict "$shipped" $n "$(date -u +%Y-%m-%dT%H:%M:%S.000Z)" $canary "$canary_said" \
    "$changed" "${flags[@]}" || refused $run/verdict.txt $?

  # The one-line edit, written beside the appcast. From here until it is moved over the appcast, every stop takes it away (let_go).
  drop_promoting=1
  promote_into $run/promote.txt node $here/ship.js promote "$appcast" $n "$promoting" || refused $run/promote.txt $?

  # A promotion edits what is live, so the live feed is read once before anything is put.
  rm -f $run/live-before.xml
  limited $promote_step curl -sf --max-time 120 -o "$run/live-before.xml" $feed ||
    stop "The live feed could not be read, so build $n was not promoted."
  # The time the promotion is recorded with, taken once, before the put, and the command that records it by hand, ready to paste.
  at=$(date -u +%Y-%m-%dT%H:%M:%S.000Z)
  promoted_line="node tool/studio-app/ship.js promoted ${(qqq)shipped} $n $at"
  (( ${#flags} )) && promoted_line+=" ${flags[*]}"
  live_sha=$(sha256_of "$run/live-before.xml")
  if [[ $live_sha == $(sha256_of "$promoting") ]]; then
    # An earlier promotion's put landed without being recorded: nothing is put again.
    say "The live feed already has build $n promoted, from a promotion that did not finish, so this run goes on to record it."
  elif [[ $live_sha == $(sha256_of "$appcast") ]]; then
    # The put, judged by the live feed read back, whatever cf ended with: both are held with soft_limit, so that a put that ran out of
    # time after the object landed still goes on to the read back.
    soft_limit=1
    limited $promote_step cf r2 objects put appcast.xml --bucket-name brimm-studio-updates --file "$promoting" --content-type application/xml
    put_code=$?
    [[ -e $run/timed-out ]] && say "The put of appcast.xml ran out of time, so the live feed is read back to see whether it landed."
    rm -f $run/live-put.xml
    limited $promote_step curl -sf --max-time 120 -o "$run/live-put.xml" $feed
    read_code=$?
    soft_limit=0
    if (( read_code == 0 )) && [[ $(sha256_of "$run/live-put.xml") == $(sha256_of "$promoting") ]]; then
      (( put_code == 0 )) || say "cf ended with $put_code, but the live feed is the promoted appcast, so the promotion goes on."
    elif (( read_code == 0 )) && [[ $(sha256_of "$run/live-put.xml") == $live_sha ]]; then
      stop "The promoted appcast could not be put, so build $n is not promoted. The releases folder's appcast is as it was."
    else
      stop "The promoted appcast may have been put: the live feed could not be read, or is neither the appcast as it was nor the promoted one. Look at the live feed before anything else. Nothing was recorded, and the releases folder's appcast is as it was."
    fi
  else
    stop "The releases folder's appcast is not the live feed, so build $n was not promoted. They must agree before a promotion: find out why first."
  fi
  mv -f "$promoting" "$appcast" ||
    stop "The promoted appcast was put, but could not be moved over the releases folder's appcast, so nothing was recorded. Look at the live feed before anything else."
  drop_promoting=0

  # The live feed must come back as the appcast that was put; otherwise nothing is recorded, and the person is told how to record it.
  came_back="The live feed came back different from the promoted appcast, and the releases folder's appcast is promoted already, so nothing was recorded. Look at the live feed before anything else: when it is the releases folder's appcast, record the promotion by hand with node tool/studio-app/ship.js promoted $releases/shipped.json $n $at and the flags given."
  not_read="The live feed could not be read after the promoted appcast was put, and the releases folder's appcast is promoted already, so nothing was recorded. Look at the live feed before anything else: when it is the releases folder's appcast, record the promotion by hand with node tool/studio-app/ship.js promoted $releases/shipped.json $n $at and the flags given."
  timeout_note="$not_read"$'\n'"$promoted_line"
  rm -f $run/live.xml
  limited $promote_step curl -sf --max-time 120 -o "$run/live.xml" $feed || stop "$not_read"$'\n'"$promoted_line"
  [[ $(sha256_of "$run/live.xml") == $(sha256_of "$appcast") ]] || stop "$came_back"$'\n'"$promoted_line"

  # The record. The live feed is promoted by now, so a record that fails says what ship.js said and the command that records it.
  not_recorded="The live feed offers build $n to the proven Macs now, but shipped.json does not record it. Do not run --promote again: record it by hand:"
  timeout_note="$not_recorded"$'\n'"$promoted_line"
  promote_into $run/promoted.txt node $here/ship.js promoted "$shipped" $n "$at" "${flags[@]}" || {
    [[ -s $run/promoted.txt ]] && say "$(<$run/promoted.txt)"
    say "$not_recorded"
    stop "$promoted_line"
  }
  timeout_note=
  say "Build $n is promoted: every Mac on the proven channel is offered it now."
  say "$backup_now"
  exit 0
fi

if [[ -z $in_worktree ]]; then
  # 1. A clean source. A run's folder binds its commit only once Apple has been asked about it; until then an earlier run's folder is
  # taken away whole and the run starts afresh.
  kept=
  if [[ -f $run/commit.txt ]] && [[ -e $run/notary-id.txt || -e $run/notarized.txt ]]; then
    kept=$(<$run/commit.txt)
    [[ $kept =~ '^[0-9a-f]{40}$' ]] || stop_at 1 "commit.txt in $run does not name a commit. Find out why before $run is removed."
    [[ -n $commit && $commit != $kept ]] &&
      stop_at 1 "$run is a release of $kept that Apple has been asked about. Remove $run to release another commit as $version."
    say "Going on with the release of $kept begun before."
  else
    [[ -e $run/source ]] && git -C "$repo" worktree remove --force "$run/source"
    rm -rf -- $run/*(DN) || stop_at 1 "The earlier run's files in $run could not be taken away."
    # Forgets a worktree whose folder went with the rest, should git not have removed it itself.
    git -C "$repo" worktree prune
  fi

  limited 1 git -C "$repo" fetch origin main || stop "$(stopped 1)"
  # Step 1 judges the commit's launch words and kinds of page by this copy's ship.js, so this copy must be origin/main's: an older one
  # (a live checkout not yet pulled) would let through a commit whose app does not know the words, or whose Studio does not know the
  # kinds of page, the newest one requires, --commit's older commit among them. Its ship.js is judged by its git blob against
  # origin/main's, whatever commit is released.
  started_js=$(git -C "$repo" hash-object -- "$here/ship.js" 2>/dev/null) &&
    main_js=$(git -C "$repo" rev-parse --verify -q "refs/remotes/origin/main:tool/studio-app/ship.js" 2>/dev/null) &&
    [[ -n $started_js && $started_js == "$main_js" ]] ||
    stop_at 1 "The ship.sh that was started is not origin/main's (its ship.js differs), so nothing was built: start ship.sh from a copy at origin/main."
  if [[ -n $kept ]]; then
    c=$kept
  elif [[ -n $commit ]]; then
    c=$commit
  else
    c=$(git -C "$repo" rev-parse --verify -q refs/remotes/origin/main) || stop_at 1 "origin/main could not be read."
  fi
  limited 1 git -C "$repo" merge-base --is-ancestor "$c" refs/remotes/origin/main 2>/dev/null ||
    stop_at 1 "That commit is not on origin/main, so it is not released. Merge it first."
  limited 1 git -C "$repo" cat-file -e "${c}:tool/studio-app/ship.sh" 2>/dev/null ||
    stop_at 1 "That commit has no ship.sh of its own, so this one does not release it."
  # Code from before Delete from Dropbox… reads neither the record's mark nor this Mac's note, and would copy a deleted recording back into
  # Dropbox. So no such commit is released, a bad release's undo included: undo it with a revert that keeps deleted-note.js and its readers.
  limited 1 git -C "$repo" cat-file -e "${c}:tool/deleted-note.js" 2>/dev/null ||
    stop_at 1 "That commit is from before Delete from Dropbox…, and would put a deleted recording back, so it is not released."
  # sh writes git's output to the file, so that limited holds one external command and the run's own words do not go there too.
  limited 1 /bin/sh -c 'exec "$@" > "$0"' "$run/Core.swift" git -C "$repo" show "${c}:tool/studio-app/Sources/Core.swift" ||
    stop_at 1 "That commit's Core.swift could not be read, so whether its app knows the launch words is not known."
  limited 1 node $here/ship.js launch-words "$run/Core.swift" || stop "$(stopped 1)"
  # Each Mac's storyboards.json keeps a page of every kind a release has staged, and a Studio that meets a kind it does not know refuses
  # every storyboard there: so the commit's storyboard-opening.js must know them all (ship.js PAGE_KINDS), the guide's among them.
  limited 1 /bin/sh -c 'exec "$@" > "$0"' "$run/storyboard-opening.js" git -C "$repo" show "${c}:tool/storyboard-opening.js" ||
    stop_at 1 "That commit's storyboard-opening.js could not be read, so whether its Studio knows every kind of page a Mac may hold is not known."
  limited 1 node $here/ship.js page-kinds "$run/storyboard-opening.js" || stop "$(stopped 1)"
  # Reel Kit's starting style (tool/brand/reel-kit) is held to the design file, DESIGN-2026.md in Dropbox, which this Mac's settings
  # name: one out of step with it would carry another brand onto every Mac. This copy's design-sync.js judges the commit's style.json
  # against the file, read fresh: its typefaces, and each colour that has a job in the file (design-sync.js STYLE_JOBS). It says what is
  # out of step and what to run, or that the file cannot be read, and either stops the run. The colours set by hand (BY_HAND) have no
  # job in the file: it names them and does not check them. On Jason's word, --without-design-check skips the check, and the run says
  # so: for when this Mac cannot read the file, or for an undo (--commit) whose good commit's style is from before the file changed.
  if (( without_design_check )); then
    say "Reel Kit's starting style was not checked against the design file, on Jason's word (--without-design-check)."
  else
    limited 1 /bin/sh -c 'exec "$@" > "$0"' "$run/reel-kit-style.json" git -C "$repo" show "${c}:tool/brand/reel-kit/style.json" ||
      stop_at 1 "That commit's Reel Kit starting style could not be read, so whether it is in step with the design file is not known."
    limited 1 node "${here:h}/design-sync.js" check "$run/reel-kit-style.json" || stop "$(stopped 1)"
  fi

  # A worktree kept from a run Apple was asked about is used again only when it is at that commit and git status finds no change in it;
  # otherwise it is taken away and made again.
  stale=
  if [[ -e $run/source ]]; then
    if [[ $(git -C "$run/source" rev-parse HEAD 2>/dev/null) != $c ]]; then
      stale="The worktree in $run is not at $c and could not be taken away."
    elif ! said_status=$(git -C "$run/source" status --porcelain 2>/dev/null) || [[ -n $said_status ]]; then
      stale="The worktree in $run has changes of its own and could not be taken away."
    fi
  fi
  if [[ -n $stale ]]; then
    git -C "$repo" worktree remove --force "$run/source"
    rm -rf -- "$run/source"
    git -C "$repo" worktree prune
    [[ -e $run/source ]] && stop_at 1 "$stale Remove $run/source and run the same command again."
  fi
  if [[ ! -e $run/source ]]; then
    limited 1 git -C "$repo" worktree add --detach "$run/source" "$c" || stop_at 1 "The worktree of $c could not be made in $run."
  fi
  print -r -- "$c" > $run/commit.txt || stop_at 1 "commit.txt could not be written in $run."

  # Steps 2 to 10 are the worktree's own ship.sh's. This copy waits for it, rather than handing over to it, so that it can take the
  # worktree away once the release is recorded.
  /bin/zsh "$run/source/tool/studio-app/ship.sh" --in-worktree "$c" --version "$version" --builds "$builds" --releases "$releases" \
    --vendor "$vendor" --sparkle "$sparkle" "${passed[@]}"
  code=$?
  # 10, the end of the record: once the release is published and recorded, the worktree goes. The rest of the run's folder, the built
  # app and its zip among it, is kept. The release is out by then, so a removal that fails or runs out of time is a note, and the run
  # still ends with 0.
  if (( code == 0 )); then
    soft_limit=1
    limited 10 git -C "$repo" worktree remove --force "$run/source" ||
      say "The release is published and recorded, but its worktree in $run/source could not be taken away. Remove it with git worktree remove --force when nothing is using it."
    say "$backup_now"
  fi
  exit $code
fi

# From here on this is the worktree's own copy, and $here is in the worktree. Its source must be at the commit it was given, or the
# tests and the build would be of other code than the release names.
[[ $(git -C "$repo" rev-parse HEAD 2>/dev/null) == "$in_worktree" ]] ||
  stop_at 1 "The worktree in $run is not at $in_worktree, so nothing was tested or built. Remove $run/source and run the same command again."

# 2. The tests, all of them, in the clean copy.
cd "$run/source/tool" || stop_at 2 "The worktree's tool folder could not be opened."
limited 2 node --test || stop_at 2 "The tests did not all pass in a clean copy of that commit, so nothing was built."

# 3. The vendored programs: sealed under this commit's pins, and the four programs as built the ones vendor-built.pin.json names.
limited 3 node $here/vendor.js check "$vendor" || stop "$(stopped 3)"
limited 3 node $here/vendor.js built "$vendor" || stop "$(stopped 3)"
[[ -f $sparkle ]] || stop_at 3 "Sparkle's archive is not a file at $sparkle."
# The GPL source zip the built app's licences point at on the update host, under source/, must be there: one request for its headers.
source_name=$(node $here/vendor.js source-name) || stop_at 3 "The vendor pins could not be read, so the source zip's name is not known."
limited 3 curl -sfI --max-time 60 -o /dev/null "https://updates.thebrimminsights.com/source/$source_name" ||
  stop_at 3 "The source zip this build's licences name, $source_name, is not on the update host. Put it there first: release.sh's --source prints the command."

# 4. The number: one above the newest build, on which the releases folder and the live feed must agree, and they must be the same
# bytes. The lock is taken first and held to the end of the run.
[[ -d $releases ]] || stop_at 4 "$no_folder"
take_lock || stop_at 4 "$(lock_said $? "nothing was built")"
trap let_go EXIT
unfinished=$releases/unfinished-release.txt
if [[ -e $unfinished ]]; then
  stop_at 4 "An earlier release here did not finish ($(<$unfinished)). Put the folder right first: take that release's zip and deltas out, put appcast.xml.before back as appcast.xml, or remove appcast.xml when there is no appcast.xml.before, then remove unfinished-release.txt."
fi
[[ -f $releases/appcast.xml ]] || stop_at 4 "There is no appcast in $releases. ship.sh makes no first release."
rm -f "$run/live.xml"
# A feed that could not be fetched leaves no live.xml, and ship.js says so.
limited 4 curl -sf --max-time 120 -o "$run/live.xml" $feed || rm -f "$run/live.xml"
# A run of this release stopped after its appcast was put and before its record, where no trap could say how to record it (SIGKILL,
# power loss), left its build on the live feed, unrecorded, and the record command in its folder (record-line.txt): a run again says
# that command, in place of the feed's refusal of a version it has.
if [[ -s $run/record-line.txt && -f $run/build.txt && -f $run/live.xml ]]; then
  begun=$(<$run/build.txt)
  if [[ $begun =~ '^[1-9][0-9]*$' && $(node $here/release.js newest "$run/live.xml" 2>/dev/null) == "$begun" &&
    $(node $here/ship.js release "$releases/shipped.json" "$begun" 2>/dev/null) == "Build $begun is not in shipped.json"* ]]; then
    say "Build $begun is on the live feed from an earlier run of this release that stopped before its record, and shipped.json does not record it, so the release is not run again. Record it by hand, then check the live feed:"
    say "$(<$run/record-line.txt)"
    stop "$(stopped 4)"
  fi
fi
next=$(node $here/ship.js next "$releases/appcast.xml" "$run/live.xml" "$version") || stop_at 4 "${next:-The next build number could not be worked out: what ship.js said is above.}"
# The pasted line never downloads or starts a build below get-studio.sh's lowest, so a release never prints a line that would refuse
# its own build.
lowest=$(node $here/ship.js lowest $repo/tool/studio-app/get-studio.sh) || stop_at 4 "$lowest"
(( next >= lowest )) ||
  stop_at 4 "get-studio.sh names build $lowest as the first that can install itself, above this release's build $next. Set its lowest to $next, then run this again."
# Every release and promotion that ended well leaves the two the same bytes; a promotion whose put landed unrecorded leaves them not.
[[ $(sha256_of "$run/live.xml") == $(sha256_of "$releases/appcast.xml") ]] ||
  stop_at 4 "The releases folder's appcast is not the live feed, though they agree on the newest build. They must be the same before a release: when a promotion did not finish, run it again with zsh tool/studio-app/ship.sh --promote <its build>; otherwise find out why first."
if [[ -e $run/build.txt ]]; then
  begun=$(<$run/build.txt)
  [[ $begun == $next ]] ||
    stop_at 4 "The next build number is now $next, but $run was begun as build $begun. Remove $run and run the same command again."
else
  print -r -- "$next" > $run/build.txt || stop_at 4 "build.txt could not be written in $run."
fi

out=$run/out
zip=$out/BRIMM-Video-Studio-$version.zip
app="$out/BRIMM Video Studio.app"
notary_id=$run/notary-id.txt
notarized=$run/notarized.txt
profile="BRIMM notary"
# Runs a command held to step $1's limit with its stdout written to the file $2, so that the run's own words never go there. Its stderr
# still reaches the terminal, so a warning cannot spoil what the file holds and an error is not hidden in it.
limited_into() {
  local step=$1 file=$2; shift 2
  limited $step /bin/sh -c 'exec "$@" > "$0"' "$file" "$@"
}
# The same, with the command's stderr written to the file as well: for spctl, which says what it found on stderr.
limited_all_into() {
  local step=$1 file=$2; shift 2
  limited $step /bin/sh -c 'exec "$@" > "$0" 2>&1' "$file" "$@"
}
# Stops at step 6 when a file kept from an earlier run ($1, holding an id and a SHA-256, a tab between) was kept for another zip than
# the one in the run's folder, or there is no zip, and otherwise sets kept_id to the id it holds.
kept_for_this_zip() {
  local file=$1 words
  words=$(<$file)
  kept_id=${words%%$'\t'*}
  [[ -f $zip && ${words#*$'\t'} == $(sha256_of "$zip") ]] ||
    stop_at 6 "$file was kept for another zip than the one in $out, so this run neither waits on Apple nor sends anything again. Remove $run and run the same command again."
}

# 5. Build and sign, unless Apple has already been asked about this run's zip. What build-app.sh says, on stdout and stderr, is kept in
# the run's folder, as release.sh's is: with --sign it says "Signed as" and the signing identity's full name, which is never printed,
# and then how to notarize by hand, which step 6 does. So only its words up to and including its Version line are shown; a failure
# shows its last lines, any that names the identity taken out, and says where the rest is kept.
built_said=$run/build-said.txt
# Whether the line $1 names the signing identity: build-app.sh's Signed as line, or any line holding an identity's full name.
names_identity() { [[ $1 == "Signed as "* || $1 == *"Developer ID Application:"* ]] }
if [[ ! -e $notary_id && ! -e $notarized ]]; then
  if limited_all_into 5 $built_said zsh $here/build-app.sh --out "$out" --version "$version" --build "$next" --vendor "$vendor" \
    --sparkle "$sparkle" --sign; then
    for line in "${(@f)$(<$built_said)}"; do
      names_identity "$line" || say "$line"
      [[ $line == "Version "*", build "*. ]] && break
    done
  else
    # Its last 40 lines: zsh gives nothing for a slice that starts before the first, so the start is worked out.
    built_lines=("${(@f)$(<$built_said)}")
    for line in "${(@)built_lines[$(( ${#built_lines} > 40 ? ${#built_lines} - 39 : 1 )),-1]}"; do
      names_identity "$line" || say "$line"
    done
    say "What build-app.sh said is in $built_said."
    stop "$(stopped 5)"
  fi
fi

# 6. Notarize: send the zip to Apple once, and on a later run wait on that same submission rather than send it again.
if [[ -e $notarized ]]; then
  kept_for_this_zip $notarized
else
  if [[ -e $notary_id ]]; then
    kept_for_this_zip $notary_id
    limited_into 6 $run/notary.json xcrun notarytool wait "$kept_id" --keychain-profile "$profile" --timeout 30m --output-format json
  else
    limited_into 6 $run/notary.json xcrun notarytool submit "$zip" --keychain-profile "$profile" --wait --timeout 30m --output-format json
  fi
  # notarytool's own exit code is not asked: its answer says how the submission stands, and one that cannot be read stops here.
  answer=$(node $here/ship.js notary $run/notary.json) || stop "$(stopped 6)"
  id=${answer%%$'\t'*} notary_status=${answer#*$'\t'}
  case $notary_status in
    "In Progress")
      print -r -- "$id"$'\t'"$(sha256_of "$zip")" > $notary_id || stop_at 6 "notary-id.txt could not be written in $run."
      stop_at 6 "Apple has not finished with build $next yet. Run the same command again later: it waits on the same submission and sends nothing again." ;;
    Accepted) ;;
    *)
      limited 6 xcrun notarytool log "$id" --keychain-profile "$profile" || say "Apple's log could not be fetched."
      rm -f $notary_id
      stop_at 6 "Apple did not accept build $next. What it said is above." ;;
  esac
  limited 6 xcrun stapler staple "$app" || stop "$(stopped 6)"
  rm -f "$zip"
  limited 6 ditto -c -k --norsrc --noextattr --keepParent "$app" "$zip" || stop "$(stopped 6)"
  limited 6 xcrun stapler validate "$app" || stop "$(stopped 6)"
  print -r -- "$id"$'\t'"$(sha256_of "$zip")" > $notarized || stop_at 6 "notarized.txt could not be written in $run."
  rm -f $notary_id
fi

# 7. The zip's checks, on a copy unpacked from it and quarantined as a download from Safari is, as a laptop will first meet it.
check=$run/check
copy="$check/BRIMM Video Studio.app"
rm -rf "$check" && mkdir -p "$check" || stop_at 7 "$check could not be emptied."
limited 7 ditto -x -k "$zip" "$check" || stop "$(stopped 7)"
limited 7 xattr -w com.apple.quarantine "0081;00000000;Safari;" "$copy" || stop "$(stopped 7)"
check_failed() { stop_at 7 "The zip's app did not pass $1." }
limited 7 codesign --verify --deep --strict "$copy" || check_failed "codesign --verify --deep --strict"
# The team that signed it, which the lines to paste carry: codesign -dv says it on stderr.
limited 7 codesign -dv --verbose=2 "$copy" 2> $run/signed.txt
team=$(node $here/ship.js team $run/signed.txt) || check_failed "the team of its signature"
limited 7 xcrun stapler validate "$copy" || check_failed "stapler validate"
limited_all_into 7 $run/spctl.txt spctl -a -t exec -vv "$copy"
spctl_code=$?
spctl_said=$(<$run/spctl.txt)
if (( spctl_code != 0 )) || [[ $spctl_said != *"source=Notarized Developer ID"* ]]; then
  # spctl's own lines name the identity that signed the app (origin=), which is never printed: only where they are kept is said.
  say "What spctl said is in $run/spctl.txt."
  check_failed "spctl, which must say Notarized Developer ID"
fi
limited 7 syspolicy_check distribution "$copy" || check_failed "syspolicy_check distribution"
limited 7 gktool scan "$copy" || check_failed "gktool scan"
# Sets found to how many things of find's -type $2 there are under $1.
count_of() {
  local -a lines
  limited_into 7 $run/found.txt find "$1" -type "$2" || stop "$(stopped 7)"
  lines=("${(@f)$(<$run/found.txt)}")
  lines=(${lines:#})
  found=${#lines}
}
count_of "$copy" f; copy_files=$found
count_of "$app" f
(( copy_files == found )) || check_failed "the count of its files"
count_of "$copy" l; copy_links=$found
count_of "$app" l
(( copy_links == found )) || check_failed "the count of its links"

kept_appcast=$run/appcast.kept.xml
before_names=$run/releases-before.txt
# Puts the releases folder back as it was before step 8: the kept appcast over appcast.xml, and every name the folder did not hold then
# taken away, release.sh's unfinished-release.txt and appcast.xml.before among them, so that the next run's step 4 finds the folder and
# the live feed agreeing. It ends with 1 when it could not. A list of names that cannot be read, is empty or does not name appcast.xml
# cannot be trusted, so then it changes nothing at all, since every name it does not hold would be taken away. INT and TERM are ignored
# while it works, so that a signal never leaves the folder put back half way; putting_back is 0 from its start, so it never runs twice.
put_back() {
  setopt local_options local_traps
  trap '' INT TERM
  local -a kept_names
  local entry said
  putting_back=0
  said=$(<$before_names) 2>/dev/null || return 1
  kept_names=("${(@f)said}")
  (( ${kept_names[(Ie)appcast.xml]} )) || return 1
  cp "$kept_appcast" "$releases/appcast.xml" || return 1
  for entry in $releases/*(DN); do
    (( ${kept_names[(Ie)${entry:t}]} )) || rm -rf -- "$entry" || return 1
  done
}
# Puts the releases folder back, then says why ($2) and that the release stopped at step $1. Should the folder not go back, it says so
# in place of $2, which says that it did.
not_put_back="The releases folder could not be put back as it was before this run. Look at it, and at the live feed, before anything else."
undo_at() {
  put_back || stop_at $1 "$not_put_back"
  stop_at $1 "$2"
}

# 8. The appcast: release.sh copies the zip into the releases folder and writes the appcast there. What it says after its Made line is
# how to publish by hand, which step 9 does, so that is not shown.
cp "$releases/appcast.xml" "$kept_appcast" || stop_at 8 "appcast.xml could not be kept in $run, so release.sh was not run."
print -rl -- $releases/*(DN:t) > $before_names || stop_at 8 "The releases folder's names could not be kept in $run, so release.sh was not run."
# From here a signal that comes between two commands ends the run as one that comes while a command runs does (signalled): limited's
# own traps stand in for these while it runs, and put them back as it returns. step_at says which step the run is at.
step_at=8
trap 'signalled 130 $step_at' INT
trap 'signalled 143 $step_at' TERM
putting_back=1
if limited_into 8 $run/release-said.txt zsh $here/release.sh --app "$app" --releases "$releases" --sparkle "$sparkle"; then
  for line in "${(@f)$(<$run/release-said.txt)}"; do
    say "$line"
    [[ $line == "Made "* ]] && break
  done
else
  [[ -s $run/release-said.txt ]] && say "$(<$run/release-said.txt)"
  undo_at 8 "release.sh did not make the appcast, so nothing was put. The releases folder is as it was before this run."
fi

# 9. Publish: each of the build's files is put and read back, and only when each came back the same, and the live feed is still what
# step 4 read, is the appcast put, last.
step_at=9
bucket=brimm-studio-updates
down=$run/down
rm -rf "$down" && mkdir -p "$down" || undo_at 9 "$down could not be emptied, so nothing was put. The releases folder is as it was before this run."
limited_into 9 $run/enclosures.txt node $here/release.js enclosures "$releases/appcast.xml" "$next" ||
  undo_at 9 "The appcast's files for build $next could not be listed, so nothing was put. The releases folder is as it was before this run."
# The list must name this build's own zip: an appcast that has lost the build's item would otherwise put nothing and record the build.
has_zip=0
for line in "${(@f)$(<$run/enclosures.txt)}"; do
  [[ ${line%%$'\t'*} == "${zip:t}" ]] && has_zip=1
done
(( has_zip )) || undo_at 9 "The appcast holds no item for build $next, so nothing was put. The releases folder is as it was before this run."
for line in "${(@f)$(<$run/enclosures.txt)}"; do
  [[ -n $line ]] || continue
  file=${line%%$'\t'*} url=${line#*$'\t'}
  type=application/octet-stream
  [[ $file == ${zip:t} ]] && type=application/zip
  not_put="$file could not be put on the update host. The appcast was not put, and the releases folder is as it was before this run."
  limited 9 cf r2 objects put "releases/$file" --bucket-name $bucket --file "$releases/$file" --content-type $type || undo_at 9 "$not_put"
  limited 9 curl -sf --max-time 600 -o "$down/$file" "$url" || undo_at 9 "$not_put"
  [[ $(sha256_of "$down/$file") == $(sha256_of "$releases/$file") ]] ||
    undo_at 9 "$file came back from the update host different from the one put. The appcast was not put, and the releases folder is as it was before this run."
done
# get-studio.sh, which the lines to paste fetch, at the address its own SHA-256 names, so that no put ever replaces a script a line
# already names: a run that stops after this put leaves every line handed out before as it was. It is put and read back, as the files
# are, unless the update host has it already; a different copy at that address, which a run that stopped could leave, is put again.
script=$repo/tool/studio-app/get-studio.sh
script_sha=$(sha256_of "$script")
script_not_put="get-studio.sh could not be put on the update host. The appcast was not put, and the releases folder is as it was before this run."
script_url=$(node $here/ship.js get-studio-url $script_sha) || undo_at 9 "$script_not_put"
rm -f "$run/get-studio-host.sh"
if limited 9 curl -sf --max-time 120 -o "$run/get-studio-host.sh" "$script_url" && [[ $(sha256_of "$run/get-studio-host.sh") == "$script_sha" ]]; then
  say "get-studio.sh on the update host is this release's already."
else
  limited 9 cf r2 objects put get-studio/$script_sha.sh --bucket-name $bucket --file "$script" --content-type text/plain || undo_at 9 "$script_not_put"
  limited 9 curl -sf --max-time 120 -o "$down/get-studio.sh" "$script_url" || undo_at 9 "$script_not_put"
  [[ $(sha256_of "$down/get-studio.sh") == "$script_sha" ]] ||
    undo_at 9 "get-studio.sh came back from the update host different from the one put. The appcast was not put, and the releases folder is as it was before this run."
fi
moved="The live feed changed while this release was made, so the appcast was not put. The releases folder is as it was before this run."
rm -f "$run/live-again.xml"
limited 9 curl -sf --max-time 120 -o "$run/live-again.xml" $feed ||
  undo_at 9 "The live feed could not be read again, so the appcast was not put. The releases folder is as it was before this run."
was=$(node $here/release.js newest "$run/live.xml") && now_newest=$(node $here/release.js newest "$run/live-again.xml") &&
  [[ $was == $now_newest ]] || undo_at 9 "$moved"
# The whole feed must be as step 4 read it, not only its newest build: a promotion changes a tag and nothing else.
[[ $(sha256_of "$run/live.xml") == $(sha256_of "$run/live-again.xml") ]] || undo_at 9 "$moved"
# The appcast is put, and the put is judged by the live feed read back, whatever cf ended with. A failure from here on says how to
# record the build by hand: the whole command step 10 would run, ready to paste, with the time the appcast was put. That command is
# written to the run's folder before the put, so that a run again after a stop no trap saw (SIGKILL, power loss) can say it at step 4.
appcast_failed="appcast.xml could not be put, or came back different. Look at the live feed before anything else: the releases folder keeps this release's appcast."
shipped_file=$releases/shipped.json
zip_sha=$(sha256_of "$zip")
published=$(date -u +%Y-%m-%dT%H:%M:%S.000Z)
record_line="node tool/studio-app/ship.js record ${(qqq)shipped_file} $next $version $in_worktree ${zip:t} $zip_sha $published"
not_recorded="appcast.xml was put, so build $next may be live to the early Macs, but shipped.json does not record it. Once the live feed is the releases folder's appcast, record it by hand:"
# Says $1 and the record command, then that the release stopped at step $2, after $3 when there is one, and ends with 1.
record_by_hand() {
  say "$1"
  say "$record_line"
  [[ -n ${3:-} ]] && say "$3"
  stop "$(stopped $2)"
}
print -r -- "$record_line" > $run/record-line.txt ||
  undo_at 9 "record-line.txt could not be written in $run, so the appcast was not put. The releases folder is as it was before this run."
# A signal from here on says how to record the build by hand, as a time-out after the put does. The note is set before putting_back
# is cleared, so that a signal between the two lines is never left with neither.
timeout_note="$not_recorded"$'\n'"$record_line"
putting_back=0
# A signal that comes from here until cf has started says so too, though nothing was put: the words hedge ("may be live"), and the
# release session's ruling (review3 B1) leaves it so. README's stopped-run paragraph says that when the live feed still offers the
# build before, the releases folder is put back by hand from appcast.kept.xml and releases-before.txt, as after a stop no trap sees.
# The put is held with soft_limit, so that one that runs out of time after the object landed still goes on to the read back.
soft_limit=1
limited 9 cf r2 objects put appcast.xml --bucket-name $bucket --file "$releases/appcast.xml" --content-type application/xml
put_code=$?
soft_limit=0
[[ -e $run/timed-out ]] && say "The put of appcast.xml ran out of time, so the live feed is read back to see whether it landed."
rm -f "$down/appcast.xml"
limited 9 curl -sf --max-time 600 -o "$down/appcast.xml" $feed || record_by_hand "$not_recorded" 9 "$appcast_failed"
live_now=$(sha256_of "$down/appcast.xml")
if [[ $live_now == $(sha256_of "$releases/appcast.xml") ]]; then
  (( put_code == 0 )) || say "cf ended with $put_code, but the live feed is this release's appcast, so the release goes on."
elif [[ $live_now == $(sha256_of "$run/live.xml") ]]; then
  # Nothing was put, so the releases folder goes back as for any other failure of step 9.
  timeout_note=
  undo_at 9 "appcast.xml could not be put: the live feed is as it was. The releases folder is as it was before this run, so the same command can be run again."
else
  record_by_hand "$not_recorded" 9 "$appcast_failed"
fi

# 10. The record. The copy that started this one takes the worktree away once this ends with 0. A record that fails leaves a build
# that is live but cannot be promoted, and that the next run counts on from, so the run says how to record it by hand.
step_at=10
record_failed="Build $next is published, but shipped.json does not record it, so it cannot be promoted yet. Record it by hand, then check the live feed:"
timeout_note="$record_failed"$'\n'"$record_line"
limited 10 node $here/ship.js record "$shipped_file" "$next" "$version" "$in_worktree" "${zip:t}" "$zip_sha" "$published" ||
  record_by_hand "$record_failed" 10
timeout_note=
# The lines to paste, each the line ship.js makes for the get-studio.sh put above and the app's team: the proven Macs' line, which
# takes the newest promoted build, and the early line for Jason's MacBook, which takes this build, checked against its zip's SHA-256.
say "The line that installs it on a new Mac, or over an older copy, once it is promoted:"
node $here/ship.js pasted-line $script_sha $team
say "The line for Jason's MacBook, which takes build $next now and sets it to early:"
node $here/ship.js pasted-line $script_sha $team $next $zip_sha early
say "Published BRIMM Video Studio $version, build $next, to the early Macs. To promote it: zsh tool/studio-app/ship.sh --promote $next"
exit 0
