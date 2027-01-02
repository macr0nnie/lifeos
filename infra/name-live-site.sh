#!/bin/bash
# Once, in the live site's folder: Docker then shows it as `lifeos-live`, beside `lifeos-test` and `lifeos-dev`. LifeOS is away for about a minute.
# The data is in infra/data, not in Docker, so it stays where it is. Running it again changes nothing.
set -euo pipefail
export MSYS_NO_PATHCONV=1 # Git Bash on Windows would rewrite /backup.sh
cd "$(dirname "$0")/.."

dc() { docker compose -f infra/docker-compose.yml "$@"; }
stop() { echo "$*" >&2; exit 1; }

main() {
  ! grep -q '^COMPOSE_PROJECT_NAME=lifeos-live' infra/.env || { echo "Already done."; exit; }
  ! grep -q '^COMPOSE_PROJECT_NAME=' infra/.env || stop "Stopped, nothing changed: this is not the live site's folder."
  [ -n "$(dc ps -q db)" ] || stop "Stopped, nothing changed: the live LifeOS has to be running."
  dc exec -T backup bash /backup.sh once "$(date +%F)-before-lifeos-live" || stop "Stopped, nothing changed: the backup failed."
  [ "$(dc exec -T backup cat /backup-status/last.json)" = "$(cat infra/data/backup-status/last.json)" ] || stop "Stopped, nothing changed: the running LifeOS keeps its data in another folder."
  # The same images under the new name, so nothing is built and the version stays.
  for s in api web backup; do docker tag "$(docker inspect -f '{{.Image}}' "$(dc ps -q "$s")")" "lifeos-live-$s"; done
  cp infra/.env infra/.env.before
  dc down
  printf '\nCOMPOSE_PROJECT_NAME=lifeos-live\n' >> infra/.env
  if dc up -d --no-build && dc exec -T web node -e "
    const ok = () => fetch('http://127.0.0.1:3000/api/v1/health').then((r) => r.ok, () => false);
    (async () => { for (let i = 0; i < 30; i++) { if (await ok()) process.exit(0); await new Promise((r) => setTimeout(r, 2000)); } process.exit(1); })()"; then
    rm infra/.env.before
    echo "Docker now shows the live site as lifeos-live, and LifeOS answers."
    exit
  fi
  dc logs --tail 40 api web || true
  dc down
  mv infra/.env.before infra/.env
  dc up -d --no-build
  stop "LifeOS did not start under the new name, so the old name is back."
}
main
