#!/bin/bash
# Puts one day's backup back: bash restore.sh 2026-12-29 [folder in backups] < key file. The key is only needed for encrypted backups (.age).
# Run it through Docker with LifeOS stopped; docs/SECURITY.md has the commands. The database from before stays next to the new one.
set -euo pipefail
day=${1:?Which day, such as 2026-12-29?} B=${BACKUP_DIR:-/backups}/${2:-} U=${UPLOAD_DIR:-/uploads} D=$PGDATABASE
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
stop() { echo "$*" >&2; exit 1; }
sql() { psql -qX -v ON_ERROR_STOP=1 -d postgres "$@"; }

open_backup() { # name in the backup, name in $work
  if [ -e "$B/$1.age" ]; then
    [ -s "$work/key" ] || cat > "$work/key"
    age -d -i "$work/key" "$B/$1.age" > "$work/$2" || stop "Nothing changed: this key does not open $1.age."
  elif [ -e "$B/$1" ]; then cp "$B/$1" "$work/$2"
  else stop "Nothing changed: there is no $1 in the backups."; fi
  gzip -t "$work/$2" || stop "Nothing changed: $1 is damaged."
}
open_backup "lifeos-$day.sql.gz" db
open_backup "uploads-$day.tar.gz" uploads

# Loaded next to the real database first, so a backup that doesn't load changes nothing.
sql -c "DROP DATABASE IF EXISTS \"${D}_new\"" -c "CREATE DATABASE \"${D}_new\""
gzip -dc "$work/db" | psql -qX -v ON_ERROR_STOP=1 --single-transaction -d "${D}_new" > /dev/null || stop "Nothing changed: the backup did not load."
old="${D}_before_$(date +%Y%m%d%H%M%S)"
sql -c "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '$D'" > /dev/null
sql -1 -c "ALTER DATABASE \"$D\" RENAME TO \"$old\"" -c "ALTER DATABASE \"${D}_new\" RENAME TO \"$D\""
tar -xzf "$work/uploads" -C "$U"
echo "LifeOS is back to $day. The database from before is still there as $old; remove it once everything looks right."
