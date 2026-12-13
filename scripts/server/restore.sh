#!/bin/sh
# Restore a backup made by backup.sh:  scripts/server/restore.sh backups/zeus360-YYYYMMDD-HHMMSS.tar.gz
# Replaces the current database and uploads. Stops the portal while it runs.
set -e
[ -f "$1" ] || { echo "Usage: $0 <backup.tar.gz>"; exit 1; }
docker compose stop zeus360
docker compose run --rm -T --entrypoint sh zeus360 -c "rm -rf /data/uploads /data/db/* && mkdir -p /data/db && tar -xzf - -C /data && mv /data/backup.db /data/db/zeus360.db" < "$1"
docker compose start zeus360
echo "Restored $1"
