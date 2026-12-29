# Backup restore drill

A green backup timestamp means the backup script finished. It does not prove a backup can be decrypted or restored, or that the offsite folder actually synced. Run a restore drill before relying on any new backup setup, and periodically afterward.

## Synthetic regression test (safe for development)

In a clean checkout, as a non-root user on Linux (or appropriate WSL environment):

1. Have the LifeOS dependencies installed and DB package built, as in CI: `pnpm install --frozen-lockfile && pnpm --filter @lifeos/db build`.
2. Make PostgreSQL 16's `initdb`, `postgres`, `pg_ctl`, `pg_dump` and `psql` available on PATH, along with `age`, `age-keygen`, Python 3, gzip, tar and sha256sum. Use matching server/client **major versions**. Do not run this against your production database.
3. Run `bash infra/tests/backup-restore-drill.sh`.

The drill creates its own fresh loopback-only PostgreSQL cluster on an available local port, applies the actual LifeOS migrations, creates a synthetic account, project, completed task and attachment, and uses the existing `infra/backup.sh once`. It never uses the regular LifeOS database, backup paths, keys or uploads. It uses a throwaway encryption identity, restores into two new databases and separate upload folders, and deletes all these scratch files when finished.

A passing run confirms:

- Unencrypted SQL plus uploads restore without SQL errors; plaintext files are not copied to the offsite directory.
- Encrypted SQL plus uploads copy to the simulated offsite directory byte-for-byte; decrypting and restoring using that copy succeeds.
- Both restored databases contain the original public and migration tables, migration count and joined fixture values. The recovered upload has the original SHA-256 hash.
- A failed database dump before success leaves no success status; a failed upload archive after success preserves the existing status and completed backup files.

This is narrower than a deployment or disaster recovery test. It does not exercise Docker image building, Windows task scheduling, a live service's backup, real offsite replication, or production credentials.

## Recovery checklist for an actual loss

Follow the existing recovery procedure in [SECURITY.md](SECURITY.md), **but restore into a separate empty database and scratch upload directory first**. Never drop the live database to test a backup. Ask the owner before any live recovery or replacement.

- Find a matching dated database and uploads pair. Copy, rather than move, the encrypted pair from the real offsite location. Confirm the offsite copy arrived independently of the host. If encryption was enabled recently, old unencrypted files may remain until normal retention removes them; protect those too.
- Retrieve the private age key from its independent secure location. Never paste it into a ticket, log or chat. Without the key, an encrypted archive cannot be recovered. Do not use a key from an unknown source.
- Match the PostgreSQL release's major version. A PostgreSQL 17 dump can contain SQL rejected by a PostgreSQL 16 server. Use strict failure checks: in Bash, `set -euo pipefail`; for the database restore, `psql -X -v ON_ERROR_STOP=1 --single-transaction`. A successful gzip/tar listing alone does not prove recoverability.
- Check the restored schema/migrations, representative task and project records, upload metadata and actual recovered file hashes/openability. Try signing in and navigating only on an isolated restored application, with external connections disabled. Preserve the original live copy until the owner has reviewed recovery results.
- Recover the private environment configuration and the separate connection-encryption key (when generated in `infra/data/secrets`), as applicable, via a separate secure backup. The nightly script backs up only the DB and uploads, not those config/secrets, external vaults or project files. Do not recreate or erase keys if recovery is uncertain.
- A successful local backup or test offsite directory is not proof of cloud/USB replication. Check the real destination independently and test recovery periodically.

## Most recent development drill

29 December 2026, canonical base `663817a`, using PostgreSQL server/client 16.16 and age 1.2.1 on a disposable Linux cluster: plaintext and encrypted offsite restores passed, including table/fixture and upload hash checks. Both injected failure cases preserved success reporting as intended. PostgreSQL client and age were extracted into scratch from their official signed package repositories; no system software was installed. The production laptop, existing backups and external accounts were not accessed.
