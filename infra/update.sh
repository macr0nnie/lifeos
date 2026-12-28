#!/bin/bash
# Updates the real LifeOS (prod): backup, newest main version, start, check. Any failure before the start leaves the running LifeOS as it was.
set -euo pipefail
export MSYS_NO_PATHCONV=1 # Git Bash on Windows would rewrite /backup.sh
cd "$(dirname "$0")/.."
MAIN=milestone-0-foundations
dc() { docker compose -f infra/docker-compose.yml "$@"; }
stop() { echo "$*" >&2; exit 1; }
answers() {
  dc exec -T web node -e "Promise.all(['/api/v1/health','/login'].map((p)=>fetch('http://127.0.0.1:3000'+p,{signal:AbortSignal.timeout(5000)}))).then((r)=>process.exit(r.every((x)=>x.ok)?0:1),()=>process.exit(1))" 2> /dev/null
}

# In a function, so bash has read all of it before the update replaces this file.
main() {
  [ "$(git branch --show-current)" = "$MAIN" ] || stop "Stopped, nothing changed: this folder is not on $MAIN. If it is your prod folder, run: git switch $MAIN"
  old=$(git rev-parse --short HEAD)
  git fetch -q origin "$MAIN" || stop "Stopped, nothing changed: could not reach GitHub."
  echo "1/4 Backing up…"
  dc exec -T backup bash /backup.sh once || stop "Stopped, nothing changed: the backup failed. LifeOS has to be running (docker compose -f infra/docker-compose.yml up -d)."
  echo "2/4 Getting the newest version…"
  git merge -q --ff-only FETCH_HEAD || stop "Stopped, LifeOS was not updated: this folder has changes of its own (git status)."
  echo "3/4 Building. LifeOS keeps running meanwhile…"
  dc build || stop "Stopped: the build failed. The old LifeOS is still running. The version before was $old."
  echo "4/4 Starting and checking…"
  if dc up -d; then
    for _ in $(seq 30); do
      if answers; then echo "Updated from $old to $(git rev-parse --short HEAD), and LifeOS answers. Open it and look at what changed."; exit; fi
      sleep 2
    done
  fi
  dc logs --tail 40 api web >&2 || true
  stop "LifeOS did not start properly. The version before was $old, and the backup is in infra/data/backups. See \"If it goes wrong\" in docs/hosting.md."
}
main
