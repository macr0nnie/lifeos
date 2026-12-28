#!/bin/bash
# Updates the real LifeOS (prod): newest version that passed GitHub's checks, backup, build, start, check. If it doesn't start, the old version
# comes back. `update.sh auto` is the hourly run (infra/auto-update.ps1): it writes to infra/update.log and skips a version that already failed.
# shortcut: no lock, so don't run this by hand while the hourly run is updating; add one if they ever collide.
set -euo pipefail
export MSYS_NO_PATHCONV=1 # Git Bash on Windows would rewrite /backup.sh
cd "$(dirname "$0")/.."
MAIN=milestone-0-foundations
RUNS="https://api.github.com/repos/macr0nnie/lifeos/actions/workflows/ci.yml/runs?branch=$MAIN&event=push&status=success&per_page=1"
AUTO=${1:-}
[ "$AUTO" != auto ] || exec >> infra/update.log 2>&1

dc() { docker compose -f infra/docker-compose.yml "$@"; }
say() { echo "$(date '+%F %T') $*"; }
stop() { say "$*" >&2; exit 1; }
short() { git rev-parse --short "$1"; }
ref() { git rev-parse -q --verify "refs/lifeos/$1" || true; }
answers() {
  dc exec -T web node -e "Promise.all(['/api/v1/health','/login'].map((p)=>fetch('http://127.0.0.1:3000'+p,{signal:AbortSignal.timeout(5000)}))).then((r)=>process.exit(r.every((x)=>x.ok)?0:1),()=>process.exit(1))" 2> /dev/null
}
start() {
  dc up -d || return 1
  for _ in $(seq 30); do
    if answers; then return; fi
    sleep 2
  done
  return 1
}

# In a function, so bash has read all of it before the update replaces this file.
main() {
  [ "$(git branch --show-current)" = "$MAIN" ] || stop "Stopped, nothing changed: this folder is not on $MAIN. If it is your prod folder, run: git switch $MAIN"
  runs=$(curl -sf --max-time 30 "$RUNS") || stop "Stopped, nothing changed: could not reach GitHub."
  new=$(grep -oE '"head_sha": *"[0-9a-f]{40}"' <<< "$runs" | grep -oE '[0-9a-f]{40}') || stop "Stopped, nothing changed: GitHub shows no version that passed its checks."
  # The version that last started, not HEAD: an update cut off halfway has moved HEAD already, and is done again.
  old=$(ref running)
  old=${old:-$(git rev-parse HEAD)}
  if [ "$(ref running)" = "$new" ]; then
    [ "$AUTO" = auto ] || say "LifeOS is up to date ($(short "$new"))."
    exit
  fi
  if [ "$AUTO" = auto ] && [ "$(ref failed)" = "$new" ]; then exit; fi
  git fetch -q origin "$MAIN" || stop "Stopped, nothing changed: could not reach GitHub."

  say "1/4 Backing up…"
  # Its own name, so tomorrow's or a later update's backup can't replace it.
  dc exec -T backup bash /backup.sh once "$(date +%F)-before-${new:0:7}" || stop "Stopped, nothing changed: the backup failed. LifeOS has to be running (docker compose -f infra/docker-compose.yml up -d)."
  say "2/4 Getting $(short "$new")…"
  git merge -q --ff-only "$new" || stop "Stopped, LifeOS was not updated: this folder has changes of its own (git status)."
  [ "$(git rev-parse HEAD)" = "$new" ] || stop "Stopped, LifeOS was not updated: this folder is ahead of the newest version that passed GitHub's checks. Try again when they are done."
  say "3/4 Building. LifeOS keeps running meanwhile…"
  dc build || { git reset -q --keep "$old"; stop "Stopped: the build failed. LifeOS is still running $(short "$old")."; }
  say "4/4 Starting and checking…"
  if start; then
    git update-ref refs/lifeos/running "$new"
    say "Updated from $(short "$old") to $(short "$new"), and LifeOS answers."
    exit
  fi

  dc logs --tail 40 api web || true
  say "$(short "$new") did not start properly. Going back to $(short "$old")…"
  git update-ref refs/lifeos/failed "$new"
  # The database is left alone: restoring it would drop entries, and an update that fails while changing it changes nothing.
  git reset -q --keep "$old" && dc build && start || stop "LifeOS is not running. The backup from before the update is in infra/data/backups. See \"If it starts but something is wrong\" in docs/hosting.md."
  stop "The update failed, and LifeOS is running $(short "$old") again. Your data was not touched by going back."
}
main
