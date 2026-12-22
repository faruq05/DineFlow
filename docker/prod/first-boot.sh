#!/bin/sh
# First start on a server. Refuses to go on while docker/prod/.env still has empty or example values.
set -eu
cd "$(dirname "$0")/../.."
env_file=docker/prod/.env
[ -f "$env_file" ] || { echo "Copy docker/prod/.env.example to $env_file and fill it in."; exit 1; }

value() { sed -n "s/^$1=//p" "$env_file" | tail -1 | tr -d '\r'; }
bad=""
for key in APP_KEY DB_PASSWORD PLATFORM_CREDENTIALS_KEY ORDER_DOMAIN STAFF_DOMAIN PLATFORM_DOMAIN SSL_EMAIL MAIL_HOST MAIL_FROM_ADDRESS; do
  v=$(value "$key")
  case "$v" in ""|*example.com*|*changeme*) bad="$bad $key" ;; esac
done
if [ "$(value APP_ENV)" = production ]; then
  [ "$(value SMS_DRIVER)" != mock ] || bad="$bad SMS_DRIVER"
  [ "$(value PAYMENT_DRIVER)" != mock ] || bad="$bad PAYMENT_DRIVER"
fi
if [ "$(value AI_ENABLED)" = true ]; then
  [ "$(value AI_INTERNAL_SECRET | wc -c)" -gt 32 ] || bad="$bad AI_INTERNAL_SECRET"
fi
[ -z "$bad" ] || { echo "Fill these in $env_file first:$bad"; exit 1; }
[ "${1:-}" != "--check" ] || { echo "Settings look complete."; exit 0; }

compose() { docker compose -f docker/prod/compose.yml --env-file "$env_file" "$@"; }
compose up -d --build
compose exec -T app php artisan migrate --force
echo "Running. Create your admin account with:"
echo "  docker compose -f docker/prod/compose.yml --env-file $env_file exec app php artisan dineflow:make-admin <your email>"
