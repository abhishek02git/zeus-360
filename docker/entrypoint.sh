#!/bin/sh
# Zeus 360 container entrypoint.
#   start   (default) seed the demo database on first run if it does not exist, then start the server
#   seed    wipe and rebuild the demo database and documents (asks no questions: only run it on purpose)
#   migrate apply pending migrations only
#   *       run any other command, e.g. `sh`
set -e
NODE="node --disable-warning=ExperimentalWarning"
DB="${DB_FILE:-$DATA_DIR/zeus360.db}"

case "$1" in
  start)
    if [ ! -s "$DB" ]; then
      if [ "${SEED_ON_FIRST_RUN:-true}" = "true" ]; then
        echo "No database at $DB: seeding the demo data (takes a minute or two)..."
        $NODE seed/run.js --force-empty-db
      else
        echo "No database at $DB and SEED_ON_FIRST_RUN=false: starting with an empty schema."
      fi
    fi
    exec $NODE src/index.js
    ;;
  seed)
    exec $NODE seed/run.js --force-empty-db
    ;;
  migrate)
    exec $NODE src/migrate.js
    ;;
  *)
    exec "$@"
    ;;
esac
