#!/bin/sh
# Start the API after checking the database is reachable and its tables are current.
set -eu
cd /app
php artisan package:discover --ansi
php artisan migrate --force
php artisan config:cache
php artisan route:cache
php artisan storage:link 2>/dev/null || true
exec frankenphp run --config /etc/frankenphp/Caddyfile --adapter caddyfile
