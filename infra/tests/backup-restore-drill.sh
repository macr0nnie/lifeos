#!/usr/bin/env bash
# Synthetic only. Creates its own disposable cluster, databases, and upload/backup directories.
set -euo pipefail
umask 077
cd "$(dirname "$0")/../.."
if [[ "$(id -u)" == 0 ]]; then echo 'Run as a non-root user (initdb requires this).' >&2; exit 1; fi
for tool in initdb pg_ctl postgres pg_dump psql age age-keygen python3 pnpm gzip tar sha256sum; do
  command -v "$tool" >/dev/null || { echo "Missing $tool" >&2; exit 1; }
done
# Keep dump format aligned with the release's PostgreSQL major version.
major() { "$1" --version | grep -oE '[0-9]+\.[0-9]+' | head -1 | cut -d. -f1; }
if [[ "$(major postgres)" != "$(major pg_dump)" || "$(major postgres)" != "$(major psql)" ]]; then
  echo 'Use matching PostgreSQL server, pg_dump and psql major versions.' >&2; exit 1
fi
# Never inherit a production connection, service, options, or backup directory.
while read -r name; do unset "$name"; done < <(compgen -e | grep '^PG' || true)
work=$(mktemp -d)
started=false
cleanup() {
  if "$started"; then pg_ctl -D "$work/db" stop -m fast >/dev/null || true; fi
  rm -rf -- "$work"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

port=$(python3 - <<'PY'
import socket
with socket.socket() as s:
    s.bind(('127.0.0.1', 0))
    print(s.getsockname()[1])
PY
)
initdb -D "$work/db" -U lifeos_drill --auth=trust --no-locale >/dev/null
pg_ctl -D "$work/db" -l "$work/postgres.log" -o "-h 127.0.0.1 -p $port -k ''" start >/dev/null
started=true
export PGHOST=127.0.0.1 PGPORT="$port" PGUSER=lifeos_drill PGDATABASE=lifeos_drill_source
sql() { psql -X -v ON_ERROR_STOP=1 "$@"; }
sql -d postgres -c 'CREATE DATABASE lifeos_drill_source' >/dev/null
# Fixed loopback URL overrides DATABASE_URL for the migration process only.
DATABASE_URL="postgres://lifeos_drill@127.0.0.1:$port/lifeos_drill_source" pnpm db:migrate

export UPLOAD_DIR="$work/uploads" BACKUP_DIR="$work/backups" OFFSITE_DIR="$work/offsite" STATUS_DIR="$work/status"
mkdir -p "$UPLOAD_DIR/nested" "$BACKUP_DIR" "$OFFSITE_DIR" "$STATUS_DIR" "$work/fail-status"
# Seed a representative real-schema user -> project -> task plus an attachment.
printf 'LifeOS synthetic upload for backup drill\n' > "$UPLOAD_DIR/nested/sample.txt"
bytes=$(wc -c < "$UPLOAD_DIR/nested/sample.txt")
sql -v nbytes="$bytes" <<'SQL' >/dev/null
INSERT INTO users(id,display_name) VALUES ('00000000-0000-4000-8000-000000000001','Synthetic backup owner');
INSERT INTO projects(id,user_id,name,color) VALUES ('00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000001','Synthetic project','mauve');
INSERT INTO tasks(id,user_id,project_id,title,status,completed_at) VALUES ('00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002','Synthetic task','done','2026-12-20T12:00:00Z');
INSERT INTO attachments(id,user_id,entity,entity_id,file_name,mime,size_bytes,storage_path) VALUES ('00000000-0000-4000-8000-000000000004','00000000-0000-4000-8000-000000000001','project','00000000-0000-4000-8000-000000000002','sample.txt','text/plain',:nbytes,'nested/sample.txt');
SQL

# The same schema and fixture values must appear in the newly restored database.
snapshot() {
  sql -Aqt -d "$1" <<'SQL'
SELECT schemaname || '.' || tablename FROM pg_tables WHERE schemaname IN ('public','drizzle') ORDER BY 1;
SELECT count(*) FROM drizzle.__drizzle_migrations;
SELECT u.display_name,p.name,t.title,t.status,a.file_name,a.mime,a.size_bytes,a.storage_path
FROM users u JOIN projects p ON p.user_id=u.id JOIN tasks t ON t.project_id=p.id
JOIN attachments a ON a.user_id=u.id AND a.entity_id=p.id;
SQL
}
snapshot "$PGDATABASE" > "$work/source.txt"
grep -Fq 'Synthetic backup owner|Synthetic project|Synthetic task|done|sample.txt|text/plain|' "$work/source.txt"
source_hash=$(sha256sum "$UPLOAD_DIR/nested/sample.txt" | cut -d' ' -f1)
day=$(date +%F)
check_restore() {
  local db=$1 target=$2
  snapshot "$db" > "$work/$db.txt"
  cmp "$work/source.txt" "$work/$db.txt"
  test "$(sha256sum "$target/nested/sample.txt" | cut -d' ' -f1)" = "$source_hash"
}
check_status() {
  python3 - "$STATUS_DIR/last.json" "$1" <<'PY'
import json, sys
from datetime import datetime, timezone
status = json.load(open(sys.argv[1]))
assert status['copied'] is (sys.argv[2] == 'true'), status
at = datetime.fromisoformat(status['at'].replace('Z', '+00:00'))
assert abs((datetime.now(timezone.utc) - at).total_seconds()) < 300, status
PY
}

# Failure before the first successful run must not advertise a successful backup.
if PGDATABASE=lifeos_drill_missing STATUS_DIR="$work/fail-status" BACKUP_AGE_RECIPIENT= BACKUP_COPY_DIR= bash infra/backup.sh once > "$work/expected-failure.log" 2>&1; then
  echo 'Unexpected successful backup of missing database' >&2; exit 1
fi
test ! -e "$work/fail-status/last.json"

# Plaintext: restore database and uploads to fresh destinations, never copied offsite.
BACKUP_AGE_RECIPIENT= BACKUP_COPY_DIR="$OFFSITE_DIR" bash infra/backup.sh once
check_status false
test -z "$(find "$OFFSITE_DIR" -mindepth 1 -print -quit)"
sql -d postgres -c 'CREATE DATABASE lifeos_drill_plain' >/dev/null
mkdir "$work/plain-uploads"
gzip -dc "$BACKUP_DIR/lifeos-$day.sql.gz" | sql -d lifeos_drill_plain --single-transaction >/dev/null
tar -xzf "$BACKUP_DIR/uploads-$day.tar.gz" -C "$work/plain-uploads"
check_restore lifeos_drill_plain "$work/plain-uploads"
echo 'PASS: unencrypted database and uploads restored; no offsite copy'

# Encrypted: generate a throwaway key; check exact offsite ciphertext, restore from offsite only.
age-keygen -o "$work/drill-key.txt" 2>"$work/keygen.log"
recipient=$(age-keygen -y "$work/drill-key.txt")
BACKUP_AGE_RECIPIENT="$recipient" BACKUP_COPY_DIR="$OFFSITE_DIR" bash infra/backup.sh once
check_status true
cmp "$BACKUP_DIR/lifeos-$day.sql.gz.age" "$OFFSITE_DIR/lifeos-$day.sql.gz.age"
cmp "$BACKUP_DIR/uploads-$day.tar.gz.age" "$OFFSITE_DIR/uploads-$day.tar.gz.age"
sql -d postgres -c 'CREATE DATABASE lifeos_drill_encrypted' >/dev/null
mkdir "$work/encrypted-uploads"
age -d -i "$work/drill-key.txt" "$OFFSITE_DIR/lifeos-$day.sql.gz.age" | gzip -d | sql -d lifeos_drill_encrypted --single-transaction >/dev/null
age -d -i "$work/drill-key.txt" "$OFFSITE_DIR/uploads-$day.tar.gz.age" | tar -xzf - -C "$work/encrypted-uploads"
check_restore lifeos_drill_encrypted "$work/encrypted-uploads"
echo 'PASS: encrypted offsite database and uploads restored; ciphertext copies match'

# Failure after success must leave the last success record intact (even after the dump succeeded).
cp "$STATUS_DIR/last.json" "$work/last-success.json"
sha256sum "$BACKUP_DIR/lifeos-$day.sql.gz.age" "$BACKUP_DIR/uploads-$day.tar.gz.age" "$OFFSITE_DIR/lifeos-$day.sql.gz.age" "$OFFSITE_DIR/uploads-$day.tar.gz.age" > "$work/last-files.sha256"
if UPLOAD_DIR="$work/missing-uploads" BACKUP_AGE_RECIPIENT="$recipient" BACKUP_COPY_DIR="$OFFSITE_DIR" bash infra/backup.sh once > "$work/expected-upload-failure.log" 2>&1; then
  echo 'Unexpected successful backup of missing uploads' >&2; exit 1
fi
cmp "$STATUS_DIR/last.json" "$work/last-success.json"
sha256sum -c "$work/last-files.sha256" >/dev/null
echo 'PASS: failed runs preserve last-success status and existing completed backup files'
