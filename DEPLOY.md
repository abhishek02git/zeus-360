# Deploying Zeus 360 to a server

The portal ships as one Docker image: the API and the built web client together. All data (the SQLite database and generated or uploaded documents) lives in one Docker volume mounted at `/data`.

GitHub builds the image on every push to `main` and publishes it as `ghcr.io/abhishek02git/zeus-360:latest`.

## What the server needs

- Linux with Docker Engine and the Compose plugin (`docker compose version`)
- 2 GB RAM is enough; about 1 GB of disk for the image and data
- One open port (default 8080), or a reverse proxy with HTTPS in front

## First install

```sh
# 1. Get the deployment files (compose file, .env template, helper scripts)
git clone https://github.com/abhishek02git/zeus-360.git
cd zeus-360

# 2. Log Docker in to GitHub's registry (the repo and image are private).
#    Use a GitHub personal access token with the read:packages scope.
echo <TOKEN> | docker login ghcr.io -u abhishek02git --password-stdin

# 3. Settings
cp .env.example .env
openssl rand -hex 32          # paste the result into JWT_SECRET
nano .env                     # set JWT_SECRET and SEED_PASSWORD

# 4. Start
docker compose pull
docker compose up -d
docker compose logs -f        # the first start seeds the demo data (1-2 minutes)
```

Open `http://<server>:8080` and sign in as `clara.kelly@circlek.example` with the `SEED_PASSWORD` you chose. The seed prints all demo users in the log.

No registry access? Build on the server instead: `docker compose build` then `docker compose up -d`.

## Update to a new version

```sh
git pull                      # picks up compose or script changes
docker compose pull
docker compose up -d          # database migrations run automatically on start
```

Data in the volume is kept. New migrations in `server/migrations` are applied at start-up.

## Database and seed scripts

| Task | Command |
|---|---|
| Rebuild the demo data from scratch (deletes everything) | `sh scripts/server/reseed.sh` |
| Back up database and documents | `sh scripts/server/backup.sh` → `backups/zeus360-<time>.tar.gz` |
| Restore a backup | `sh scripts/server/restore.sh backups/<file>.tar.gz` |
| Apply migrations only | `docker compose run --rm zeus360 migrate` |
| Shell inside the container | `docker compose exec zeus360 sh` |

The seed is deterministic: the same Circle K demo world every time, with the portal clock pinned to 15 Dec 2026. It runs automatically only when the volume has no database (`SEED_ON_FIRST_RUN=true`).

Locally (without Docker): `npm run install:all`, `npm run seed`, then `npm run dev`.

## HTTPS

Logins use a refresh cookie marked `Secure` in production, which browsers only send over HTTPS.

- **Plain HTTP test box:** keep `COOKIE_SECURE=false` in `.env`.
- **Production:** put a reverse proxy with a certificate in front, set `COOKIE_SECURE=true` and `TRUST_PROXY=1`, and publish only to the proxy, for example with Caddy:

```
zeus360.example.com {
    reverse_proxy localhost:8080
}
```

## Settings (`.env`)

| Variable | Required | Meaning |
|---|---|---|
| `JWT_SECRET` | yes | Signs logins. Long random string; changing it signs everyone out. |
| `SEED_PASSWORD` | first run | Password given to every demo user by the seed. |
| `HOST_PORT` | no | Port on the server (default 8080). |
| `COOKIE_SECURE` | no | `false` for plain HTTP; `true` behind HTTPS. |
| `TRUST_PROXY` | no | Set to `1` behind a reverse proxy. |
| `BASE_PATH` | no | URL prefix when served under a sub-path, e.g. `/zeus-360` for `https://host/zeus-360`. Works whether or not the proxy strips the prefix. |
| `SEED_ON_FIRST_RUN` | no | `false` to start with an empty database. |
| `ANTHROPIC_API_KEY` | no | Turns on the Claude engine for Ask Zeus; without it the built-in engine answers. |
| `ASSISTANT_MODEL` | no | Claude model for Ask Zeus (default `claude-opus-5-5`). |
