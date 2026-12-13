#!/bin/sh
# Proves a dump can be restored: loads it into a new scratch database, counts rows, removes the scratch database.
# The real database is never touched.
#   sh docker/restore-drill.sh backups/db-YYYYMMDD-HHMMSS.dump [compose file] [env file]
set -eu
export MSYS_NO_PATHCONV=1 # Git Bash on Windows would rewrite container paths.
DUMP="$1"
COMPOSE_FILE="${2:-docker/compose.yml}"
ENV_FILE="${3:-docker/.env}"
SCRATCH="restore_drill_$(date +%s)"
dc() { docker compose -f "$COMPOSE_FILE" --env-file "$ENV_FILE" "$@"; }
pg() { dc exec -T postgres sh -c "$1"; }

pg "createdb -U \"\$POSTGRES_USER\" $SCRATCH"
# Only the database made above is ever dropped.
trap 'pg "dropdb -U \"\$POSTGRES_USER\" $SCRATCH"' EXIT
dc exec -T postgres sh -c "pg_restore --no-owner --exit-on-error -U \"\$POSTGRES_USER\" -d $SCRATCH" < "$DUMP"
pg "psql -U \"\$POSTGRES_USER\" -d $SCRATCH -tAc 'select (select count(*) from tenants) || \$\$ restaurants, \$\$ || (select count(*) from orders) || \$\$ orders, \$\$ || (select count(*) from payments) || \$\$ payments\$\$'"
echo "Restore drill passed."
