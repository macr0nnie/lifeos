#!/bin/bash
# Updates the real LifeOS (prod): newest version that passed GitHub's checks, backup, build, start, check. If it doesn't start, the old version
# comes back. `update.sh auto` is the daily run (infra/auto-update.ps1): it writes to infra/update.log, skips a version that already failed, and
# leaves LifeOS alone when it wasn't built from the main version by this script. By hand, that is replaced.
# shortcut: no lock, so don't run this by hand while the daily run is updating; add one if they ever collide.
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
# One line per service.
inspect() { for s in "${@:2}"; do docker inspect -f "$1" "$(dc ps -q "$s")" || return 1; done; }
answers() {
  dc exec -T web node -e "Promise.all(['/api/v1/health','/login'].map((p)=>fetch('http://127.0.0.1:3000'+p,{signal:AbortSignal.timeout(5000)}))).then((r)=>process.exit(r.every((x)=>x.ok)?0:1),()=>process.exit(1))" 2> /dev/null
}
start() {
  dc up -d --no-build || return 1
  for _ in $(seq 30); do
    if answers; then return; fi
    sleep 2
  done
  return 1
}

# In a function, so bash has read all of it before the update replaces this file.
main() {
  [ "$(git branch --show-current)" = "$MAIN" ] || stop "Stopped, nothing changed: this folder is not on $MAIN. If it is your prod folder, run: git switch $MAIN"
  if [ "$AUTO" = auto ]; then # The laptop may have just started: up to 10 minutes for Docker and LifeOS
    for _ in $(seq 60); do
      if answers; then break; fi
      sleep 10
    done
  fi
  runs=$(curl -sf --max-time 30 --retry 5 --retry-delay 10 --retry-all-errors "$RUNS") || stop "Stopped, nothing changed: could not reach GitHub."
  new=$(grep -oE '"head_sha": *"[0-9a-f]{40}"' <<< "$runs" | grep -oE '[0-9a-f]{40}') || stop "Stopped, nothing changed: GitHub shows no version that passed its checks."
  images=$(inspect '{{.Config.Image}} {{.Image}}' web api backup) || stop "Stopped, nothing changed: LifeOS has to be running (docker compose -f infra/docker-compose.yml up -d)."
  # Set by the build below, so it is empty when something else built what is running.
  running=$(inspect '{{index .Config.Labels "lifeos.version"}}' web api | sort -u)
  if [ "$running" = "$new" ]; then
    [ "$AUTO" = auto ] || say "LifeOS is up to date ($(short "$new"))."
    exit
  fi
  if [ "$AUTO" = auto ] && [ "$(git rev-parse -q --verify refs/lifeos/failed || true)" = "$new" ]; then exit; fi
  git fetch -q origin "$MAIN" || stop "Stopped, nothing changed: could not reach GitHub."
  [ -z "$(git status --porcelain)" ] || stop "Stopped, nothing changed: this folder has changes of its own (git status)."
  old=$running
  if ! git merge-base --is-ancestor "${running:-none}" "$new" 2> /dev/null; then
    [ "$AUTO" != auto ] || stop "Skipped, nothing changed: the running LifeOS has code that isn't known to be in the main version. When it is, run by hand: bash infra/update.sh"
    say "The running LifeOS was not built from the main version by this script. It is being replaced."
    old=$(git rev-parse HEAD)
  fi

  say "1/4 Backing up…"
  # Its own name, so tomorrow's or a later update's backup can't replace it.
  dc exec -T backup bash /backup.sh once "$(date +%F)-before-${new:0:7}" || stop "Stopped, nothing changed: the backup failed."
  # Starting from any other folder than the one with the data would open an empty LifeOS.
  [ "$(dc exec -T backup cat /backup-status/last.json)" = "$(cat infra/data/backup-status/last.json)" ] || stop "Stopped, nothing changed: the running LifeOS keeps its data in another folder. Update it from there."
  # Docker may delete an old image as soon as a new one takes its name. With a second name it stays, and going back needs no build.
  while read -r name id; do
    docker tag "$id" "$name:before" || stop "Stopped, nothing changed: could not keep the old version to go back to."
  done <<< "$images"
  say "2/4 Getting $(short "$new")…"
  git merge -q --ff-only "$new" || stop "Stopped, LifeOS was not updated: this folder has commits of its own (git status)."
  [ "$(git rev-parse HEAD)" = "$new" ] || stop "Stopped, LifeOS was not updated: this folder is ahead of the newest version that passed GitHub's checks. Try again when they are done."
  say "3/4 Building. LifeOS keeps running meanwhile…"
  LIFEOS_VERSION=$new dc build || { go_back || true; stop "Stopped: the build failed. The old LifeOS is still running."; }
  say "4/4 Starting and checking…"
  if start; then
    say "Updated from $(short "$old") to $(short "$new"), and LifeOS answers."
    exit
  fi

  dc logs --tail 40 api web || true
  say "$(short "$new") did not start properly. Going back…"
  git update-ref refs/lifeos/failed "$new"
  # The database is left alone: restoring it would drop entries, and an update that fails while changing it changes nothing.
  go_back && start || stop "LifeOS is not running. The backup from before the update is in infra/data/backups. See \"If it starts but something is wrong\" in docs/hosting.md."
  stop "The update failed, and the old LifeOS is running again. Your data was not touched by going back."
}
go_back() {
  git reset -q --keep "$old" || return 1
  while read -r name _; do docker tag "$name:before" "$name" || return 1; done <<< "$images"
}
main
