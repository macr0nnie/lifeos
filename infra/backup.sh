#!/bin/sh
# A compressed dump every night; dumps older than 14 days are pruned.
while true; do
  pg_dump | gzip > "/backups/lifeos-$(date +%F).sql.gz"
  find /backups -name 'lifeos-*.sql.gz' -mtime +14 -delete
  sleep 86400
done
