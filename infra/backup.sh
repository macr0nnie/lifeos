#!/bin/bash
# Every day: the database and the uploads folder, each compressed and, when BACKUP_AGE_RECIPIENT is set, encrypted with age.
# Encrypted copies also go to /offsite (any folder you mount there, e.g. OneDrive or a USB drive). Old files are pruned.
# `bash backup.sh once` makes one backup and stops; a second word names it instead of today's date.
set -euo pipefail
B=${BACKUP_DIR:-/backups} U=${UPLOAD_DIR:-/uploads} O=${OFFSITE_DIR:-/offsite} S=${STATUS_DIR:-/backup-status} # overridable for tests

backup() {
  copied=false
  day=${1:-$(date +%F)}
  if [ -n "${BACKUP_AGE_RECIPIENT:-}" ]; then
    pg_dump | gzip | age -r "$BACKUP_AGE_RECIPIENT" > "$B/lifeos-$day.sql.gz.age.tmp"
    tar -C "$U" -czf - . | age -r "$BACKUP_AGE_RECIPIENT" > "$B/uploads-$day.tar.gz.age.tmp"
    for f in "$B"/*-"$day".*.tmp; do mv "$f" "${f%.tmp}"; done
    if [ -d "$O" ]; then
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
  find "$B" -name '*-*.gz*' -mtime +14 -delete
  # LifeOS shows this, and warns when it gets old. Written last, so it only ever means a finished backup.
  printf '{"at":"%s","copied":%s}\n' "$(date -u +%FT%TZ)" "$copied" > "$S/last.json.tmp"
  mv "$S/last.json.tmp" "$S/last.json"
}

if [ "${1:-}" = once ]; then backup "${2:-}"; exit; fi
# Checks the clock every 10 minutes: one 24-hour sleep would stand still while a laptop is asleep. A failed backup is tried again.
while true; do
  if [ -z "$(find "$S" -name last.json -mmin -1440)" ]; then
    bash "$0" once || echo "Backup failed $(date)" >&2 # its own process, so set -e applies
  fi
  sleep 600
done
