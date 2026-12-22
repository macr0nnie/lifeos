#!/bin/bash
# Every night: the database and the uploads folder, each compressed and, when BACKUP_AGE_RECIPIENT is set, encrypted with age.
# Encrypted copies also go to /offsite (any folder you mount there, e.g. OneDrive or a USB drive). Old files are pruned.
# `bash backup.sh once` makes one backup and stops.
set -euo pipefail
B=${BACKUP_DIR:-/backups} U=${UPLOAD_DIR:-/uploads} O=${OFFSITE_DIR:-/offsite} # overridable for the restore test

backup() {
  day=$(date +%F)
  if [ -n "${BACKUP_AGE_RECIPIENT:-}" ]; then
    pg_dump | gzip | age -r "$BACKUP_AGE_RECIPIENT" > "$B/lifeos-$day.sql.gz.age.tmp"
    tar -C "$U" -czf - . | age -r "$BACKUP_AGE_RECIPIENT" > "$B/uploads-$day.tar.gz.age.tmp"
    for f in "$B"/*-"$day".*.tmp; do mv "$f" "${f%.tmp}"; done
    if [ -d "$O" ]; then
      cp "$B/lifeos-$day.sql.gz.age" "$B/uploads-$day.tar.gz.age" "$O"/
      find "$O" -name '*.age' -mtime +30 -delete
    fi
  else
    # Never copied off this PC: without a key these files are readable by anyone who has them.
    pg_dump | gzip > "$B/lifeos-$day.sql.gz.tmp"
    tar -C "$U" -czf - . > "$B/uploads-$day.tar.gz.tmp"
    for f in "$B"/*-"$day".*.tmp; do mv "$f" "${f%.tmp}"; done
  fi
  find "$B" -name '*-*.gz*' -mtime +14 -delete
}

if [ "${1:-}" = once ]; then backup; exit; fi
while true; do
  bash "$0" once || echo "Backup failed $(date)" >&2 # its own process, so set -e applies
  sleep 86400
done
