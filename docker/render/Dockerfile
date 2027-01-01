# Render trial: one service that serves the Laravel API and the public website.
# The guest app, dashboard and platform admin are not part of this trial yet.

FROM node:22-alpine AS website
RUN npm install -g pnpm@12
WORKDIR /src
COPY frontend/ ./
ARG SITE_URL=""
RUN pnpm install --frozen-lockfile && SITE_URL="$SITE_URL" pnpm --filter @dineflow/website build

FROM composer:2 AS vendor
WORKDIR /app
COPY backend/composer.json backend/composer.lock ./
RUN composer install --no-dev --no-scripts --no-autoloader --prefer-dist --no-interaction
COPY backend/ ./
RUN composer dump-autoload --optimize --no-scripts

FROM dunglas/frankenphp:1-php8.3-alpine
RUN install-php-extensions pdo_pgsql pgsql intl zip bcmath gd opcache pcntl
# The image gives the binary a file capability that Render's containers refuse to run with.
RUN apk add --no-cache libcap && setcap -r /usr/local/bin/frankenphp || true
ENV APP_ENV=production SERVER_NAME=:8080
WORKDIR /app
COPY --from=vendor /app /app
COPY --from=website /src/apps/website/dist /app/site
COPY docker/render/Caddyfile /etc/frankenphp/Caddyfile
COPY docker/render/start.sh /usr/local/bin/start-dineflow
RUN chmod +x /usr/local/bin/start-dineflow \
 && mkdir -p storage/app/public storage/framework/cache storage/framework/sessions storage/framework/views storage/logs bootstrap/cache \
 && chown -R www-data:www-data storage bootstrap/cache
EXPOSE 8080
CMD ["start-dineflow"]
