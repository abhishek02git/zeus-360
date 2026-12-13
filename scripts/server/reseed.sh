#!/bin/sh
# Wipe the database and rebuild the Circle K demo data and documents. Everything entered on the server is lost.
set -e
printf "This deletes all data in the Zeus 360 database and rebuilds the demo. Type RESEED to continue: "
read ans; [ "$ans" = "RESEED" ] || { echo "Cancelled."; exit 1; }
docker compose stop zeus360
docker compose run --rm zeus360 seed
docker compose start zeus360
