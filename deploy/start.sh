#!/bin/sh
# Run once on the new server, in the folder holding docker-compose.yml and .env:
#   GH_TOKEN=<github token with read:packages> sh start.sh
set -e
[ -n "$GH_TOKEN" ] && echo "$GH_TOKEN" | docker login ghcr.io -u abhishek02git --password-stdin
docker compose pull
docker compose up -d
command -v ufw >/dev/null && sudo ufw allow 80/tcp || true
echo "Started. First start seeds the demo data (about 1 minute)."
echo "Open http://$(hostname -I 2>/dev/null | awk '{print $1}')  and sign in as clara.kelly@circlek.example"
grep SEED_PASSWORD .env
