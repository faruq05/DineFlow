#!/bin/sh
# Database dump and uploaded photos into ./backups. Run from the repository root, e.g. nightly by cron:
#   sh docker/backup.sh docker/prod/compose.yml docker/prod/.env
# Copy the files off the server; a backup on the same disk is not a backup.
set -eu
export MSYS_NO_PATHCONV=1 # Git Bash on Windows would rewrite container paths.
COMPOSE_FILE="${1:-docker/compose.yml}"
ENV_FILE="${2:-docker/.env}"
OUT="${BACKUP_DIR:-backups}"
STAMP="$(date +%Y%m%d-%H%M%S)"
dc() { docker compose -f "$COMPOSE_FILE" --env-file "$ENV_FILE" "$@"; }

mkdir -p "$OUT"
umask 077
dc exec -T postgres sh -c 'pg_dump -Fc -U "$POSTGRES_USER" -d "$POSTGRES_DB"' > "$OUT/db-$STAMP.dump"
dc exec -T app tar -C /var/www/backend/storage/app/public -cz . > "$OUT/uploads-$STAMP.tar.gz"
echo "$OUT/db-$STAMP.dump"
