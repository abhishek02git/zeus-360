#!/bin/sh
# Back up the Zeus 360 database and uploaded files from the running container to ./backups/<timestamp>.tar.gz
set -e
TS=$(date +%Y%m%d-%H%M%S)
mkdir -p backups
# Consistent copy of the live SQLite database (VACUUM INTO), then archive it with the uploads.
docker compose exec -T zeus360 node --disable-warning=ExperimentalWarning -e "
const {DatabaseSync}=require('node:sqlite'); const fs=require('fs');
fs.rmSync('/data/backup.db',{force:true});
new DatabaseSync(process.env.DATA_DIR+'/zeus360.db').exec(\"VACUUM INTO '/data/backup.db'\");"
docker compose exec -T zeus360 tar -czf - -C /data backup.db uploads > "backups/zeus360-$TS.tar.gz"
docker compose exec -T zeus360 rm -f /data/backup.db
echo "Saved backups/zeus360-$TS.tar.gz"
