#!/bin/bash
# Puts one day's backup back: bash restore.sh 2026-12-29 [folder in backups] < key file. The key is only needed for encrypted backups (.age).
# Run it through Docker with LifeOS stopped; docs/SECURITY.md has the commands. The database from before stays next to the new one.
set -euo pipefail
day=${1:?Which day, such as 2026-12-29?} B=${BACKUP_DIR:-/backups}/${2:-} U=${UPLOAD_DIR:-/uploads} K=${SECRETS_DIR:-/secrets}/data.key D=$PGDATABASE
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
# What people saved is encrypted with a key of its own. Backups from before that, and unencrypted ones, come without it.
if [ -e "$B/key-$day.gz.age" ]; then open_backup "key-$day.gz" datakey; fi

# Loaded next to the real database first, so a backup that doesn't load changes nothing.
sql -c "DROP DATABASE IF EXISTS \"${D}_new\"" -c "CREATE DATABASE \"${D}_new\""
gzip -dc "$work/db" | psql -qX -v ON_ERROR_STOP=1 --single-transaction -d "${D}_new" > /dev/null || stop "Nothing changed: the backup did not load."
if [ ! -e "$work/datakey" ] && [ ! -s "$K" ] && [ "$(psql -qXAt -d "${D}_new" -c "SELECT to_regclass('data_key_check') IS NOT NULL")" = t ]; then
  stop "Nothing changed: this backup can only be read with its data.key. Put your copy in infra/data/secrets first."
fi
now=$(date +%Y%m%d%H%M%S) old="${D}_before_$now"
rm -f "$K.new"
if [ -e "$work/datakey" ] && ! gzip -dc "$work/datakey" | cmp -s - "$K"; then
  gzip -dc "$work/datakey" > "$K.new"
  chmod 600 "$K.new" && chown --reference="$(dirname "$K")" "$K.new"
fi
sql -c "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '$D'" > /dev/null
sql -1 -c "ALTER DATABASE \"$D\" RENAME TO \"$old\"" -c "ALTER DATABASE \"${D}_new\" RENAME TO \"$D\""
if [ -e "$K.new" ]; then
  [ ! -e "$K" ] || { mv "$K" "$K.before-$now"; echo "The key of the database from before is now infra/data/secrets/data.key.before-$now."; }
  mv "$K.new" "$K"
fi
tar -xzf "$work/uploads" -C "$U"
echo "LifeOS is back to $day. The database from before is still there as $old; remove it once everything looks right."
