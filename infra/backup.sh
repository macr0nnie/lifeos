#!/bin/bash
# Every day: the database and the uploads folder, each compressed and, when BACKUP_AGE_RECIPIENT is set, encrypted with age.
# The database keeps what people save encrypted. Its key goes along only in encrypted backups, so a backup that isn't can't be read without infra/data/secrets.
# Encrypted copies also go to /offsite (any folder you mount there, e.g. OneDrive or a USB drive). Old files are pruned.
# With BACKUP_FETCH_URL it also brings in the encrypted backups of another LifeOS, such as the public one, and keeps 30 days of them.
# `bash backup.sh once` makes one backup and stops; a second word names it instead of today's date.
# `bash backup.sh fetch` only brings in the others.
set -euo pipefail
B=${BACKUP_DIR:-/backups} U=${UPLOAD_DIR:-/uploads} O=${OFFSITE_DIR:-/offsite} S=${STATUS_DIR:-/backup-status} K=${SECRETS_DIR:-/secrets}/data.key # overridable for tests

backup() {
  copied=false
  day=${1:-$(date +%F)}
  if [ -n "${BACKUP_AGE_RECIPIENT:-}" ]; then
    pg_dump | gzip | age -r "$BACKUP_AGE_RECIPIENT" > "$B/lifeos-$day.sql.gz.age.tmp"
    tar -C "$U" -czf - . | age -r "$BACKUP_AGE_RECIPIENT" > "$B/uploads-$day.tar.gz.age.tmp"
    [ ! -e "$K" ] || gzip -c "$K" | age -r "$BACKUP_AGE_RECIPIENT" > "$B/key-$day.gz.age.tmp"
    for f in "$B"/*-"$day".*.tmp; do mv "$f" "${f%.tmp}"; done
    if [ -d "$O" ]; then
      [ ! -e "$B/key-$day.gz.age" ] || cp "$B/key-$day.gz.age" "$O"/
      cp "$B/lifeos-$day.sql.gz.age" "$B/uploads-$day.tar.gz.age" "$O"/
      find "$O" -name '*.age' -mtime +30 -delete
      # Without BACKUP_COPY_DIR, /offsite is a folder on this same disk.
      [ -z "${BACKUP_COPY_DIR:-}" ] || copied=true
    fi
  else
    # Never copied off this PC: without a key these files are readable by anyone who has them.
    pg_dump | gzip > "$B/lifeos-$day.sql.gz.tmp"
    tar -C "$U" -czf - . > "$B/uploads-$day.tar.gz.tmp"
    for f in "$B"/*-"$day".*.tmp; do mv "$f" "${f%.tmp}"; done
  fi
  find "$B" -maxdepth 1 -name '*-*.gz*' -mtime +14 -delete
  # LifeOS shows this, and warns when it gets old. Written last, so it only ever means a finished backup.
  printf '{"at":"%s","copied":%s}\n' "$(date -u +%FT%TZ)" "$copied" > "$S/last.json.tmp"
  mv "$S/last.json.tmp" "$S/last.json"
}

# The last two weeks, so a laptop that was off catches up. LifeOS shows the newest day it has and warns when that gets old.
fetch() {
  mkdir -p "$B/other"
  newest=
  for ago in $(seq 13 -1 0); do
    day=$(date -d "-$ago day" +%F)
    for f in "key-$day.gz.age" "lifeos-$day.sql.gz.age" "uploads-$day.tar.gz.age"; do
      [ -e "$B/other/$f" ] && continue
      if curl -fsS --max-time 1800 -o "$B/other/.part" "$BACKUP_FETCH_URL/$f" 2> /dev/null && head -c 21 "$B/other/.part" | grep -q '^age-encryption.org/v1$'; then
        mv "$B/other/.part" "$B/other/$f"
      fi
    done
    [ -e "$B/other/lifeos-$day.sql.gz.age" ] && [ -e "$B/other/uploads-$day.tar.gz.age" ] && newest="\"${day}T00:00:00Z\""
  done
  rm -f "$B/other/.part"
  find "$B/other" -name '*.age' -mtime +30 -delete
  printf '{"at":%s}\n' "${newest:-null}" > "$S/other.json.tmp"
  mv "$S/other.json.tmp" "$S/other.json"
}

if [ "${1:-}" = once ]; then backup "${2:-}"; exit; fi
if [ "${1:-}" = fetch ]; then fetch; exit; fi
[ -n "${BACKUP_FETCH_URL:-}" ] || rm -f "$S/other.json"
# Checks the clock every 10 minutes: one 24-hour sleep would stand still while a laptop is asleep. A failed backup is tried again.
while true; do
  if [ -z "$(find "$S" -name last.json -mmin -1440)" ]; then
    bash "$0" once || echo "Backup failed $(date)" >&2 # its own process, so set -e applies
  fi
  if [ -n "${BACKUP_FETCH_URL:-}" ] && [ -z "$(find "$S" -name other.json -mmin -60)" ]; then
    bash "$0" fetch || echo "Bringing in the other backups failed $(date)" >&2
  fi
  sleep 600
done
