#!/bin/bash
# Updates the LifeOS in this folder to its branch on GitHub: backup, build, start, check. The live site is on `prod`, which only the owner
# moves; the test site is on `stage`, the newest main version that passed all checks. Their old names are `release` and `tested`. If the new version doesn't start, the old one comes
# back. `update.sh auto` runs every 15 minutes (infra/auto-update.ps1): it writes to infra/update.log, skips a version
# that already failed, and leaves LifeOS alone when it wasn't built from that branch by this script. By hand, that is replaced.
# shortcut: no lock, so don't run this by hand while the automatic run is updating; add one if they ever collide.
set -euo pipefail
export MSYS_NO_PATHCONV=1 # Git Bash on Windows would rewrite /backup.sh
cd "$(dirname "$0")/.."
BRANCH=$(git branch --show-current)
AUTO=${1:-}
IMAGES=${LIFEOS_IMAGES:-ghcr.io/macr0nnie/lifeos}
[ "$AUTO" != auto ] || exec >> infra/update.log 2>&1

dc() { docker compose -f infra/docker-compose.yml "$@"; }
say() { echo "$(date '+%F %T') $*"; }
stop() {
  # The automatic run would repeat the same line every 15 minutes.
  [ "$AUTO" = auto ] && tail -n 1 infra/update.log | grep -qF -- "$*" || say "$*" >&2
  exit 1
}
short() { git rev-parse --short "$1"; }
# One line per service.
inspect() { for s in "${@:2}"; do docker inspect -f "$1" "$(dc ps -q "$s")" || return 1; done; }
answers() {
  dc exec -T web node -e "Promise.all(['/api/v1/health','/login'].map((p)=>fetch('http://127.0.0.1:3000'+p,{signal:AbortSignal.timeout(5000)}))).then((r)=>process.exit(r.every((x)=>x.ok)?0:1),()=>process.exit(1))" 2> /dev/null
}
# The images GitHub tested and stored under the code they were built from (the `stage` job in ci.yml). A release has the same code as the version
# on `dev` that passed, so it gets that one's images.
download() {
  code=$(git rev-parse 'HEAD^{tree}')
  for s in web api backup; do docker pull -q "$IMAGES-$s:$code" > /dev/null 2>&1 || return 1; done
  while read -r name _; do
    docker tag "$IMAGES-${name##*-}:$code" "$name" && docker rmi "$IMAGES-${name##*-}:$code" > /dev/null || return 1
  done <<< "$images"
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
  case $BRANCH in
    release | prod) name=prod ;;
    tested | stage) name=stage
      grep -q '^COMPOSE_PROJECT_NAME=lifeos-test' infra/.env || stop "Stopped, nothing changed: only the test site may be on the $BRANCH branch. In the live folder, run: git switch prod" ;;
    *) stop "Stopped, nothing changed: this folder is on neither the live nor the test site's branch. In the live folder, run: git switch prod" ;;
  esac
  # Once GitHub has the new name, this folder moves to it. That changes no files.
  if [ "$BRANCH" != "$name" ] && git fetch -q origin "$name" 2> /dev/null; then
    git switch -qC "$name"
    say "This folder now follows $name instead of $BRANCH."
    BRANCH=$name
  fi
  git fetch -q origin "$BRANCH" || stop "Stopped, nothing changed: could not get the $BRANCH branch from GitHub."
  new=$(git rev-parse FETCH_HEAD)
  images=$(inspect '{{.Config.Image}} {{.Image}}' web api backup) || stop "Stopped, nothing changed: LifeOS has to be running (docker compose -f infra/docker-compose.yml up -d)."
  # Set by the build below, so it is empty when something else built what is running.
  running=$(inspect '{{index .Config.Labels "lifeos.version"}}' web api | sort -u)
  if [ "$running" = "$new" ] || [ "$(git rev-parse -q --verify "$running^{tree}" 2> /dev/null)" = "$(git rev-parse "$new^{tree}")" ]; then
    [ "$AUTO" = auto ] || say "LifeOS is up to date ($(short "$new"))."
    exit
  fi
  if [ "$AUTO" = auto ] && [ "$(git rev-parse -q --verify refs/lifeos/failed || true)" = "$new" ]; then exit; fi
  [ -z "$(git status --porcelain)" ] || stop "Stopped, nothing changed: this folder has changes of its own (git status)."
  old=$running
  if ! git merge-base --is-ancestor "${running:-none}" "$new" 2> /dev/null; then
    [ "$AUTO" != auto ] || stop "Skipped, nothing changed: the running LifeOS has code that isn't known to be in the $BRANCH branch. When it is, run by hand: bash infra/update.sh"
    say "The running LifeOS was not built from the $BRANCH branch by this script. It is being replaced."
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
  [ "$(git rev-parse HEAD)" = "$new" ] || stop "Stopped, LifeOS was not updated: this folder is ahead of the $BRANCH branch on GitHub."
  say "3/4 Getting the images that GitHub tested. LifeOS keeps running meanwhile…"
  download || { say "They can't be downloaded, so this computer builds them itself…"; LIFEOS_VERSION=$new dc build; } || { failed; go_back || true; stop "Stopped: the build failed. The old LifeOS is still running. To try again, run by hand: bash infra/update.sh"; }
  say "4/4 Starting and checking…"
  if start; then
    say "Updated from $(short "$old") to $(short "$new"), and LifeOS answers."
    exit
  fi

  dc logs --tail 40 api web || true
  say "$(short "$new") did not start properly. Going back…"
  failed
  # The database is left alone: restoring it would drop entries, and an update that fails while changing it changes nothing.
  go_back && start || stop "LifeOS is not running. The backup from before the update is in infra/data/backups. See \"If it starts but something is wrong\" in docs/hosting.md."
  stop "The update failed, and the old LifeOS is running again. Your data was not touched by going back."
}
failed() { git update-ref refs/lifeos/failed "$new"; }
go_back() {
  git reset -q --keep "$old" || return 1
  while read -r name _; do docker tag "$name:before" "$name" || return 1; done <<< "$images"
}
main
