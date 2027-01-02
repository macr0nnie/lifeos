#!/bin/bash
# Makes the test site, or gives it a fresh copy of the live data, which replaces what was entered in it. Run it in the test site's own folder:
# a clone on the `stage` branch. It only reads from the live LifeOS.
set -euo pipefail
export MSYS_NO_PATHCONV=1 # Git Bash on Windows would rewrite paths inside the containers
cd "$(dirname "$0")/.."
PORT=3002

dc() { docker compose -f infra/docker-compose.yml "$@"; }
stop() { echo "$*" >&2; exit 1; }
live() {
  # `lifeos` until infra/name-live-site.sh has run.
  for project in lifeos-live lifeos; do docker ps -q -f label=com.docker.compose.project=$project -f label=com.docker.compose.service="$1"; done | head -1
}
sql() { dc exec -T db psql -q -v ON_ERROR_STOP=1 -U lifeos "$@"; }

settings() {
  origin=http://localhost:$PORT host=$(docker exec "$api" printenv RP_ID)
  # The same name as the live site, on another port, so its passkeys work here too.
  [ "$host" = localhost ] || origin=https://$host:8443
  # No Obsidian vault, project files or keys: the test site must not reach what the live one can change.
  cat > infra/.env <<END
COMPOSE_PROJECT_NAME=lifeos-test
WEB_PORT=$PORT
POSTGRES_USER=lifeos
POSTGRES_PASSWORD=test-only
POSTGRES_DB=lifeos
WEB_ORIGIN=$origin
RP_ID=$host
RP_NAME=LifeOS test
COOKIE_PREFIX=lifeos_test
TEST_SITE=1
BACKUP_STATUS_DIR=
CONNECTION_SYNC=off
PRICE_CHECKS=off
END
}

main() {
  case $(git branch --show-current) in stage | tested) ;; *) stop "Stopped: this folder is not on the test site's branch." ;; esac
  [ ! -L infra/data ] || stop "Stopped: infra/data is a link. The test site needs data of its own."
  db=$(live db) api=$(live api)
  [ -n "$db" ] && [ -n "$api" ] || stop "Stopped: the live LifeOS has to be running."
  [ -e infra/.env ] || settings
  grep -q '^COMPOSE_PROJECT_NAME=lifeos-test' infra/.env || stop "Stopped: infra/.env is not the test site's."

  LIFEOS_VERSION=$(git rev-parse HEAD) dc build
  dc up -d --wait db
  # Complete and without its connected accounts before the test site gets to see it.
  sql -d postgres -c 'DROP DATABASE IF EXISTS incoming' -c 'CREATE DATABASE incoming'
  docker exec "$db" sh -c 'pg_dump --no-owner --no-privileges -U "$POSTGRES_USER" "$POSTGRES_DB"' | sql -d incoming > /dev/null
  sql -d incoming -c 'DELETE FROM connections' -c 'DELETE FROM sessions'
  dc stop api web backup
  # The copy can only be read with the live site's key. A live site from before encryption has none.
  docker exec "$api" sh -c 'cat /secrets/data.key 2> /dev/null || true' |
    dc run --rm -T --no-deps --user root api sh -c 'umask 077; cat > /secrets/data.key.new; if [ -s /secrets/data.key.new ]; then mv /secrets/data.key.new /secrets/data.key; else rm /secrets/data.key.new; fi'
  docker exec "$api" tar -C /uploads -cf - . |
    dc run --rm -T --no-deps --user root api sh -c 'find /uploads -mindepth 1 -delete && tar -C /uploads -xf - && chown -R node /uploads /secrets'
  sql -d postgres -c 'DROP DATABASE IF EXISTS lifeos WITH (FORCE)' -c 'ALTER DATABASE incoming RENAME TO lifeos'
  dc up -d --no-build
  curl -sf --retry 30 --retry-delay 2 --retry-all-errors "http://localhost:$PORT/api/v1/health" > /dev/null || stop "The test site did not start: docker compose -f infra/docker-compose.yml logs api"
  echo "The test site runs at $(grep '^WEB_ORIGIN=' infra/.env | cut -d= -f2-) with a fresh copy of the live data."
  case $(grep '^WEB_ORIGIN=' infra/.env) in *https*) echo "If it doesn't open yet, run once: tailscale serve --bg --https=8443 $PORT" ;; esac
}
main
