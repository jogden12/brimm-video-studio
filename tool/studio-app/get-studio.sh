#!/bin/zsh -f
# get-studio.sh: one line pasted into Terminal puts the newest BRIMM Video Studio in Applications in place of any older copy, with
# nobody clicking (design 8, as Jason's rulings of 2 December shape it), or says in one sentence why not and leaves the Mac as it was.
# The pasted line fetches this script from the update host, checks it against the SHA-256 the line itself carries, and runs it:
#   /bin/zsh -f get-studio.sh --team <team> [--build <n> --zip <sha256>] [--updates early]
#   --team     the ten capital letters or digits of the team that signs BRIMM Video Studio. The line carries it; no file here names it.
#   --build    the build to install, whatever its tag on the feed, with --zip, the SHA-256 of its zip, which the download must match.
#              Without them, the newest proven build that can take over is installed.
#   --updates  early: the line for an early Mac. It is handed to the new copy, which writes it into this Mac's settings.
# It runs as /bin/zsh -f and uses only what every Mac has, since a Mac with no copy has no node: curl, ditto, codesign, spctl, plutil,
# launchctl, shasum, stat, id, uname, mkdir, rm, sleep and zsh itself. It never runs a developer's tool, such as xcrun, stapler or
# python3, whose stand-ins on a Mac without the command line tools ask a person to install them, nor sed. Every number from the feed,
# a file or the line is checked as digits before any arithmetic or comparison, since zsh would run a command hidden in one. Every
# curl starts curl -q, so that no ~/.curlrc is read, and takes https alone.
# A line pasted as the Mac's administrator (after sudo) is refused first, by id alone; then a development Mac, or settings it cannot
# judge, by plutil alone; both before anything is made, loaded or downloaded.
# Then it takes a lock of its own in Studio's install folder, so that two lines pasted at once never run together; reads the feed;
# refuses a build older than the first that knows --take-over (lowest=, below), or older than a copy already in Applications;
# downloads the zip with curl into a run folder of its own, named by the build, this run's process number and a random number, so
# that nothing is quarantined and no two runs share a folder; and checks the copy: its signature against one requirement (Apple's
# anchor, Developer ID, the line's team, Studio's identifier) and against the requirement of each copy it could replace, its name,
# its build, that it knows --take-over, and last its notarization.
# The new copy does the replacing, since macOS lets an app replace another app signed by the same team, while Terminal would need a
# person's leave. So the script starts it with --take-over as a one-shot launchd job of its own, from a job file in the install
# folder: macOS then takes it for a process of its own, as it takes the updater's installer, and not for Terminal's child, and it
# goes on if this window is closed. The script prints the job's result lines as they come. It never boots out a job that has not
# ended, one running or about to start: at its start it says an install is under way, and at its end it leaves the job to finish.
# Once it has handed over, the script never changes, renames or removes a bundle, its own run folder's copy included: the take-over
# does all of that (Jason's ruling of 15:45), since macOS guards a checked app from other teams' code, and this script is Terminal's
# child. A copy is removed here only before its assessment, or because it failed it, and a run folder an earlier run left is never
# removed here: the next take-over's begin clears it.
# What a stop, or a signal (Control-C, or the window closed), leaves before the hand-over: the install folder, its lock let go,
# with what earlier runs left in it but the feed, which goes, and, once step 10 has begun, an earlier run's job file and result
# file, which step 10 replaces and removes. This run's folder goes too, with its download and its copy, until the copy has passed
# its assessment; from then on it is left for the next take-over's begin, as this run's job file is when a signal comes between its
# writing and the hand-over. From the hand-over on, a signal only lets the lock go.
# It ends with 0 when the new copy is installed, its window is open, or this Mac has a newer build; with 1 when it stops, saying why;
# and with 2, saying how it is called, for words it does not take. Test hooks: BRIMM_GET_PATH, its PATH (/usr/bin:/bin:/usr/sbin:/sbin
# by default); BRIMM_GET_APPLICATIONS, the Applications folder (/Applications by default); BRIMM_GET_LIMIT, the longest wait for the
# job, in seconds (7200 by default); BRIMM_GET_END_WAIT, the longest wait for the job to end after its last line (60 by default); and
# BRIMM_GET_EVERY, the time between two looks at the job, in tenths of a second (20 by default), halved for the looks after its last
# line. Any of the last three that is not digits, or BRIMM_GET_EVERY at 0, is not taken: its default is.
emulate -R zsh
set -u

# The first build that knows --take-over: release 2's own, build 6, since ship.sh's next build is the feed's newest plus one and
# release 1 is build 5. The line never downloads or starts an older build, which could not take over. ship.sh's step 4 stops a
# release only when its own build is below this line. Were another build published before a release that first knows --take-over,
# whoever publishes it raises this line by hand to that release's build: otherwise a line that picks the other build refuses it after
# its download, as one without take-over.js, with the Mac unchanged (the plan's Decided 18).
lowest=6

umask 022
export PATH=${BRIMM_GET_PATH:-/usr/bin:/bin:/usr/sbin:/sbin}
zmodload zsh/datetime
# A signal ends the script by way of exit, so that the exit trap (tidy) does its work: a window closed while it works leaves no lock,
# and, before the hand-over, nothing of this run's.
trap 'exit 1' INT TERM HUP

feed=https://updates.thebrimminsights.com/appcast.xml
releases=https://updates.thebrimminsights.com/releases/
bundle_id=com.thebrimm.video-studio
label=com.thebrimm.take-over
app_file="BRIMM Video Studio.app"
# The two places copies are looked for, as the take-over looks (take-over-copies.js), and the words a person reads for each.
place_dirs=("${BRIMM_GET_APPLICATIONS:-/Applications}" "$HOME/Applications")
place_words=("Applications" "your own Applications folder")
already="BRIMM Video Studio is already being installed on this Mac. Wait for it to finish, then paste the line again."
not_whole="The download did not come whole, so nothing was changed. Paste the line again."
not_ready="BRIMM Video Studio's install folder on this Mac could not be made ready, so nothing was changed. Ask Jason."

say() { print -r -- "$@" }

# Says $1 and ends the script with 1.
stop() {
  say "$1"
  exit 1
}

# The words the line was given are not ones this script takes: the person is told, in plain words and naming no path, to paste the
# whole line again.
usage() {
  say "The line's words are not right: copy the whole line again from Jason's message."
  exit 2
}

# Whether $1 is a build's number as Studio writes one: 1 to 9 digits, the first not 0, as a run folder's name has it (RUN_FOLDER).
build_like() { [[ $1 == <-> && $1 != 0* && ${#1} -le 9 ]] }

# Sleeps $1 tenths of a second, $1 a number this script worked out from digits it checked.
nap() { sleep $(( $1 / 10 )).$(( $1 % 10 )) }

# The value of the key $2 in the Info.plist of the copy at $1, as plutil prints it, or nothing. plutil's own words, which name the
# path, are never shown.
info_of() { plutil -extract "$2" raw -o - -- "$1/Contents/Info.plist" 2>/dev/null }

# Whether the folder at $1, and not a link, is a copy of BRIMM Video Studio at build $n.
build_n_at() {
  [[ -d $1 && ! -L $1 ]] || return 1
  [[ $(info_of "$1" CFBundleIdentifier) == "$bundle_id" && $(info_of "$1" CFBundleVersion) == "$n" ]]
}

# The designated requirement of the copy at $1, as take-over.js's designatedOf reads it: the rest of the first line codesign prints
# that starts "designated => ", or "# designated => " for one an older codesign made up. Nothing when codesign fails or prints none.
designated_of() {
  local shown line
  shown=$(codesign -d -r- "$1" 2>/dev/null) || return 0
  for line in "${(@f)shown}"; do
    if [[ $line == "designated => "* ]]; then
      print -r -- "${line#"designated => "}"
      return 0
    fi
    if [[ $line == "# designated => "* ]]; then
      print -r -- "${line#"# designated => "}"
      return 0
    fi
  done
}

# What launchctl says of the take-over's job: gone, when it is not there; ended, when it says the job is not running (state = not
# running) and has run (runs = a number above 0); or live otherwise, as when it runs or is about to (state = spawn scheduled, or not
# running with runs = 0). A job counts as ended only on those two lines, never for want of a line that says it runs, so a job that
# has not ended is never booted out.
job_state() {
  local shown line stopped=0 ran=0
  if ! shown=$(launchctl print "gui/$uid/$label" 2>/dev/null); then
    say gone
    return 0
  fi
  for line in "${(@f)shown}"; do
    line=${line//[[:space:]]/}
    [[ $line == state=notrunning ]] && stopped=1
    [[ $line == runs=<-> && $line != runs=0* ]] && ran=1
  done
  if (( stopped && ran )); then say ended; else say live; fi
}

# Whether the lock that is there is held: younger than ten seconds with no process number in it yet, since its maker writes the
# number a moment after it makes the lock (run-lock.js's RUN_LOCK_FRESH_MS rule); or younger than three hours, the script's longest
# run, with the number of a live process. A lock whose time is ahead of the clock is as young as it is far ahead. Anything else was
# left by a run that has ended, or holds a number a later process took.
lock_held() {
  local made age holder=""
  made=$(stat -f %m -- "$lock" 2>/dev/null) || return 1
  [[ $made == <-> && ${#made} -le 12 ]] || return 1
  age=$(( EPOCHSECONDS - made ))
  (( age >= 0 )) || age=$(( -age ))
  { IFS= read -r holder < "$lock/pid" } 2>/dev/null
  if [[ $holder == <-> && $holder != 0* && ${#holder} -le 9 ]]; then
    (( age < 10800 )) && kill -0 "$holder" 2>/dev/null
    return
  fi
  (( age < 10 ))
}

# Lets the lock go when it is still this run's.
let_go() {
  local holder=""
  { IFS= read -r holder < "$lock/pid" } 2>/dev/null
  [[ $holder == "$$" ]] && rm -rf -- "$lock"
}

# The exit trap's work, from step 3 on. Before the hand-over (handed_over 0): this run's folder, while own_run says it is this run's
# to remove (from its making until its copy has passed its assessment), and the feed. Then, at any time, the lock (let_go).
tidy() {
  if (( ! handed_over )); then
    (( own_run )) && rm -rf -- "$dir"
    rm -f -- "$root/appcast.xml"
  fi
  let_go
}

# Removes this run's folder, with its download and its copy, says $1 and ends with 1. Called only for a failure before the copy has
# passed its assessment: from then on the script removes no bundle.
drop_run() {
  rm -rf -- "$dir"
  stop "$1"
}

# Removes this run's folder as drop_run does, for a copy this line does not trust, $1 naming the check it failed.
distrust() { drop_run "The download is not a BRIMM Video Studio this line trusts ($1), so nothing was changed." }

# $1 as XML text, in REPLY: zsh's own escape of the five characters XML gives a meaning.
xml_of() {
  REPLY=${1//&/&amp;}
  REPLY=${REPLY//</&lt;}
  REPLY=${REPLY//>/&gt;}
  REPLY=${REPLY//\"/&quot;}
  REPLY=${REPLY//\'/&apos;}
}

# One <string> line of the job file, indented by $1, holding $2.
string_line() {
  xml_of "$2"
  say "$1<string>$REPLY</string>"
}

# The job file: the take-over's one-shot job, which runs the new copy's program once with --take-over, and --updates early when the
# line says so, in the person's own session, and is never kept alive. Its output goes to the job's log.
job_text() {
  local word
  say '<?xml version="1.0" encoding="UTF-8"?>'
  say '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">'
  say '<plist version="1.0">'
  say '<dict>'
  say $'\t<key>Label</key>'
  string_line $'\t' "$label"
  say $'\t<key>ProgramArguments</key>'
  say $'\t<array>'
  for word in "$app/Contents/MacOS/BRIMM Video Studio" --take-over "${handed[@]}"; do
    string_line $'\t\t' "$word"
  done
  say $'\t</array>'
  say $'\t<key>RunAtLoad</key>'
  say $'\t<true/>'
  say $'\t<key>LimitLoadToSessionType</key>'
  string_line $'\t' Aqua
  say $'\t<key>AssociatedBundleIdentifiers</key>'
  say $'\t<array>'
  string_line $'\t\t' "$bundle_id"
  say $'\t</array>'
  say $'\t<key>StandardOutPath</key>'
  string_line $'\t' "$root/take-over.log"
  say $'\t<key>StandardErrorPath</key>'
  string_line $'\t' "$root/take-over.log"
  say '</dict>'
  say '</plist>'
}

# Prints each whole line of the result file not printed before, but an END line, which ends the read and sets `ended`, and `code` to
# the word after it. A last line not yet whole is left for the next read.
read_result() {
  local line count=0
  [[ -f $result ]] || return 0
  {
    while IFS= read -r line; do
      (( ++count > seen )) || continue
      seen=$count
      if [[ $line == END || $line == "END "* ]]; then
        ended=1
        code=${${line#END}# }
        return 0
      fi
      say "$line"
    done < "$result"
  } 2>/dev/null
  return 0
}

# 1. A Mac, the person's own user, and the words of the line. A window where sudo was run keeps the person's home, so a line pasted
# there would make the install folder the administrator's (root's), which no later line pasted as the person could use, and would
# start the new copy where nobody is signed in: it stops here, before step 2 makes anything. When id fails, zsh's own UID is taken.
[[ $(uname -s 2>/dev/null) == Darwin ]] || stop "This is for a Mac."
uid=$(id -u 2>/dev/null)
[[ $uid == <-> ]] || uid=$UID
[[ $uid != 0 ]] || stop "This window works as the Mac's administrator, after sudo, so nothing was changed. Paste the line in a new window."
team="" build="" zip="" early=0
while (( $# )); do
  case $1 in
    --team) [[ $# -ge 2 && -z $team && -n ${2-} ]] || usage; team=$2 ;;
    --build) [[ $# -ge 2 && -z $build && -n ${2-} ]] || usage; build=$2 ;;
    --zip) [[ $# -ge 2 && -z $zip && -n ${2-} ]] || usage; zip=$2 ;;
    --updates) [[ $# -ge 2 && ${2-} == early && $early == 0 ]] || usage; early=1 ;;
    *) usage ;;
  esac
  shift 2
done
[[ ${#team} -eq 10 && -z ${team//[ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789]/} ]] || usage
if [[ -n $build || -n $zip ]]; then
  build_like "$build" || usage
  [[ ${#zip} -eq 64 && -z ${zip//[0123456789abcdef]/} ]] || usage
fi
handed=()
(( early )) && handed=(--updates early)

# 2. The settings, before anything is made, loaded or downloaded: a development Mac, or settings that cannot be judged, end here.
settings="$HOME/Library/Application Support/BRIMM Video/settings.json"
if [[ -e $settings ]]; then
  [[ $(plutil -extract version raw -o - -- "$settings" 2>/dev/null) == 1 ]] || stop "This Mac's BRIMM Video settings cannot be read, so nothing was changed."
  text=""
  { text=$(<"$settings") } 2>/dev/null
  if [[ $(plutil -extract mode raw -o - -- "$settings" 2>/dev/null) == dev || $text =~ '"mode"[[:space:]]*:[[:space:]]*"dev"' ]]; then
    stop "This Mac runs BRIMM Video Studio from its development copy, and the app does not take it over. Nothing was changed."
  fi
fi

# 3. The install folder, and this script's own lock in it, so that two lines pasted at once never run together. A lock that is not
# held is removed and made again, once. From here on the exit trap (tidy) lets it go. An install folder or a lock that cannot be
# made, or a lock that cannot take this run's number, says so in a sentence of its own.
root="$HOME/Library/Application Support/BRIMM Video/install"
lock=$root/get-studio.lock
mkdir -p -- "$root" 2>/dev/null || stop "$not_ready"
if ! mkdir -- "$lock" 2>/dev/null; then
  lock_held && stop "$already"
  rm -rf -- "$lock" 2>/dev/null
  if ! mkdir -- "$lock" 2>/dev/null; then
    [[ -d $lock ]] && stop "$already"
    stop "$not_ready"
  fi
fi
if ! { print -r -- $$ > "$lock/pid" } 2>/dev/null; then
  rm -rf -- "$lock"
  stop "$not_ready"
fi
own_run=0 handed_over=0
trap tidy EXIT

# 4. A take-over that has not ended, running or about to, is never disturbed; one that has ended, but is still loaded, is booted
# out. A run folder an earlier run left is not removed here: it may hold a copy macOS has checked and guards, and the next
# take-over's begin clears it. The job is this user's (uid, from step 1).
case $(job_state) in
  live) stop "$already" ;;
  ended) launchctl bootout "gui/$uid/$label" >/dev/null 2>&1 ;;
esac

# 5. The feed.
curl -q -fsS --proto '=https' --max-time 60 -o "$root/appcast.xml" "$feed" || stop "The update host could not be reached, so nothing was changed. Check this Mac's internet connection, then paste the line again."

# 6. The build: of each item, split at </item>, its build, whether it is tagged for a channel, and its first download that is not a
# delta, its url and its length. An item whose build is not a number written plainly is passed over.
xml=""
{ xml=$(<"$root/appcast.xml") } 2>/dev/null
versions=() tagged=() urls=() lengths=()
for item in "${(@s:</item>:)xml}"; do
  item=${item##*"<item>"}
  [[ $item == *"<sparkle:version>"*"</sparkle:version>"* ]] || continue
  version=${${item#*"<sparkle:version>"}%%"</sparkle:version>"*}
  build_like "$version" || continue
  url="" length="" rest=$item
  while [[ $rest == *"<enclosure"* ]]; do
    rest=${rest#*"<enclosure"}
    tag=${rest%%">"*}
    [[ $tag == *"sparkle:deltaFrom"* ]] && continue
    [[ $tag == *[[:space:]]url=\"* ]] && url=${${tag#*[[:space:]]url=\"}%%\"*}
    [[ $tag == *[[:space:]]length=\"* ]] && length=${${tag#*[[:space:]]length=\"}%%\"*}
    break
  done
  versions+=("$version")
  if [[ $item == *"<sparkle:channel>"* ]]; then tagged+=(1); else tagged+=(0); fi
  urls+=("$url")
  lengths+=("$length")
done
pick=0
if [[ -n $build ]]; then
  (( build >= lowest )) || stop "Build $build of BRIMM Video Studio cannot install itself from this line, so nothing was changed."
  for (( i = 1; i <= ${#versions}; i++ )); do
    if [[ ${versions[i]} == "$build" ]]; then
      pick=$i
      break
    fi
  done
  (( pick )) || stop "Build $build of BRIMM Video Studio is not on the update host, so nothing was changed."
else
  best=0
  for (( i = 1; i <= ${#versions}; i++ )); do
    if (( ! tagged[i] && versions[i] >= lowest && versions[i] > best )); then
      pick=$i
      best=${versions[i]}
    fi
  done
  (( pick )) || stop "No release of BRIMM Video Studio is ready for this Mac yet, so nothing was changed."
fi
n=${versions[pick]} url=${urls[pick]} length=${lengths[pick]}
# The download must be one file under the update host's releases folder, its name of the characters release.js allows there, and a
# zip; its length a number.
name=${url#"$releases"}
if [[ $url != "$releases"* || $name != ?*.zip || -n ${name//[ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789._~%+-]/} || $length != <-> ]]; then
  stop "The update host named a download that is not BRIMM Video Studio's, so nothing was changed."
fi

# 7. No step down: the copies in the two Applications folders, each a folder whose name ends in .app and holds "brimm" in any case,
# as the take-over finds them, whose Info.plist names Studio's bundle identifier. Which places already hold build n at
# BRIMM Video Studio.app is kept for the end, and which hold a copy of Studio there for the checks and the end.
newest=0 had_n=(0 0) studio_at=(0 0)
for i in 1 2; do
  for copy in "${place_dirs[i]}"/*.app(N/); do
    [[ ${(L)copy:t} == *brimm* ]] || continue
    [[ $(info_of "$copy" CFBundleIdentifier) == "$bundle_id" ]] || continue
    version=$(info_of "$copy" CFBundleVersion)
    if [[ ${copy:t} == "$app_file" ]]; then
      studio_at[i]=1
      [[ $version == "$n" ]] && had_n[i]=1
    fi
    if build_like "$version" && (( version > n && version > newest )); then newest=$version; fi
  done
done
if (( newest )); then
  say "This Mac has build $newest of BRIMM Video Studio, newer than build $n. Nothing was changed."
  exit 0
fi

# 8. The download, into a run folder of this run's own, made new: one already there is another run's, and is left as it is. A run
# folder that cannot be made says, as step 3 does, that the install folder could not be made ready. Once this run has made it, the
# exit trap removes it until the copy has passed its assessment (own_run).
say "Downloading BRIMM Video Studio, build $n."
dir=$root/$n-$$-$RANDOM
download=$dir/download.zip
app=$dir/$app_file
mkdir -- "$dir" 2>/dev/null || stop "$not_ready"
own_run=1
curl -q -fsS --proto '=https' --connect-timeout 60 --speed-limit 1024 --speed-time 120 --max-time 1800 -o "$download" "$url" || drop_run "$not_whole"
size=$(stat -f %z -- "$download" 2>/dev/null)
[[ $size == <-> && $size == "$length" ]] || drop_run "$not_whole"
if [[ -n $zip ]]; then
  # From standard input, which shasum names "-": a file named in its line is escaped, its line starting with a backslash, when the
  # name holds a backslash or a new line, as a home folder's name may. The braces send zsh's own words away too, were the file not
  # to open, as the script's other reads do: a 2>/dev/null after the < would come too late, since zsh opens the file first.
  { sum=$(shasum -a 256 < "$download") } 2>/dev/null
  [[ ${sum[1,64]} == "$zip" ]] || drop_run "The download is not the one this line names, so nothing was changed."
fi
ditto -x -k "$download" "$dir" >/dev/null 2>&1 || drop_run "$not_whole"
rm -f -- "$download" || drop_run "$not_whole"
[[ -d $app && ! -L $app ]] || drop_run "$not_whole"

# 9. The checks, in this order, the assessment last: so a copy is removed only before its assessment, or because it failed it. Its
# signature meets one requirement: Apple's anchor, a Developer ID certificate, the line's team and Studio's identifier. It meets the
# designated requirement of each copy of Studio it could replace that names a team, since macOS keys the privacy grants to it, as
# the take-over's may judges at its target. Its name and its build are the ones chosen, and it knows --take-over: an older build would
# open its window from the install folder, or end at once. Last, macOS assesses it as notarized.
codesign --verify --deep --strict -R "=anchor apple generic and identifier \"com.thebrimm.video-studio\" and certificate 1[field.1.2.840.113635.100.6.2.6] and certificate leaf[field.1.2.840.113635.100.6.1.13] and certificate leaf[subject.OU] = \"$team\"" "$app" >/dev/null 2>&1 || distrust "its signature"
for i in 1 2; do
  (( studio_at[i] )) || continue
  place=${place_words[i]}
  requirement=$(designated_of "${place_dirs[i]}/$app_file")
  [[ $requirement == *subject.OU* ]] || continue
  codesign --verify --deep --strict -R "=$requirement" "$app" >/dev/null 2>&1 || drop_run "The new copy of BRIMM Video Studio is not signed the way the one in ${place} is, so nothing was changed."
done
[[ $(info_of "$app" CFBundleIdentifier) == "$bundle_id" ]] || distrust "its name"
[[ $(info_of "$app" CFBundleVersion) == "$n" ]] || distrust "its build"
[[ -f $app/Contents/Resources/Studio/tool/take-over.js ]] || drop_run "Build $n of BRIMM Video Studio cannot install itself from this line, so nothing was changed."
notarized=0
if assessed=$(spctl -a -t exec -vv "$app" 2>&1); then
  for line in "${(@f)assessed}"; do
    [[ $line == "source=Notarized Developer ID" ]] && notarized=1
  done
fi
(( notarized )) || distrust "its notarization"
# The copy has passed its assessment: from here on the script removes no bundle, and the exit trap leaves the run folder.
own_run=0

# 10. The hand-over: the job file, written fresh, and the result file of an earlier run taken away. From the bootstrap on, the
# script removes no bundle: the copy passed its assessment, and a job that did not start leaves it for the next take-over's begin.
# Once the job is loaded, the exit trap takes nothing away but the lock (handed_over).
say "Handing over to the new copy."
job=$root/$label.plist
result=$root/take-over.txt
{ job_text > "$job" } 2>/dev/null
rm -f -- "$result"
if ! plutil -lint -- "$job" >/dev/null 2>&1 || ! launchctl bootstrap "gui/$uid" "$job" >/dev/null 2>&1; then
  rm -f -- "$job"
  stop "macOS did not start the new copy, so nothing was changed."
fi
handed_over=1

# 11. The take-over's lines, as they come, a look every two seconds (BRIMM_GET_EVERY), until its END line. A job that has ended, or
# is gone, and wrote no END stopped part way: what the two Applications folders hold now says how far it got, and on a Mac that had
# no copy and still has none, that nothing was changed. The older copy is hidden only when its hidden name holds a folder, and not a
# link: the take-over leaves a link there where it is, and never puts it back. One about to start is looked at again. The limit
# passing leaves it running.
seen=0 ended=0 code=""
limit=${BRIMM_GET_LIMIT:-7200}
[[ $limit == <-> && ${#limit} -le 9 ]] || limit=7200
every=${BRIMM_GET_EVERY:-20}
[[ $every == <-> && ${#every} -le 9 ]] && (( every > 0 )) || every=20
until_at=$(( EPOCHSECONDS + limit ))
while true; do
  nap $every
  read_result
  (( ended )) && break
  if [[ $(job_state) != live ]]; then
    read_result
    (( ended )) && break
    found=""
    for i in 1 2; do
      place=${place_words[i]}
      if [[ -z $found && -d "${place_dirs[i]}/.$app_file.old" && ! -L "${place_dirs[i]}/.$app_file.old" && ! -e "${place_dirs[i]}/$app_file" && ! -L "${place_dirs[i]}/$app_file" ]]; then
        found="The install stopped part way, and the older copy of BRIMM Video Studio is hidden in ${place}. Paste the line again, which puts it back."
      fi
    done
    there=0
    for i in 1 2; do
      place=${place_words[i]}
      [[ -e "${place_dirs[i]}/$app_file" || -L "${place_dirs[i]}/$app_file" ]] && there=1
      if [[ -z $found ]] && (( ! had_n[i] )) && build_n_at "${place_dirs[i]}/$app_file"; then
        found="BRIMM Video Studio, build ${n}, is in ${place}, but the install stopped before it was finished on this Mac. Open BRIMM Video Studio once, and it finishes."
      fi
    done
    if [[ -z $found ]] && (( ! studio_at[1] && ! studio_at[2] && ! there )); then
      found="The install stopped before BRIMM Video Studio was put on this Mac, so nothing was changed. Paste the line again."
    fi
    [[ -n $found ]] || found="The install ended without saying how. Open BRIMM Video Studio to see how this Mac stands."
    say "$found"
    launchctl bootout "gui/$uid/$label" >/dev/null 2>&1
    rm -f -- "$job"
    exit 1
  fi
  (( EPOCHSECONDS < until_at )) || stop "BRIMM Video Studio is still being installed, and goes on by itself. This window can be closed."
done

# 12. After END: once the job has ended, it is booted out, and its file, the result file and the feed are removed, and its log but
# for a take-over that failed, was left unfinished or was refused. The run folder is the take-over's, which removed it after its END.
# A job still running when the wait is over is left loaded, with its file: the next line's step 4 boots it out once it has ended.
# It looks twice as often as step 11, every second by default.
ending=1
[[ $code == installed || $code == window || $code == newer ]] && ending=0
end_wait=${BRIMM_GET_END_WAIT:-60}
[[ $end_wait == <-> && ${#end_wait} -le 9 ]] || end_wait=60
until_at=$(( EPOCHSECONDS + end_wait ))
while [[ $(job_state) == live ]]; do
  (( EPOCHSECONDS < until_at )) || exit $ending
  nap $(( (every + 1) / 2 ))
done
launchctl bootout "gui/$uid/$label" >/dev/null 2>&1
rm -f -- "$job" "$result" "$root/appcast.xml"
if [[ $code != failed && $code != unfinished && $code != refused ]]; then
  rm -f -- "$root/take-over.log"
fi
exit $ending
