# Production images. `app` runs PHP; `web` is Caddy with the built apps and HTTPS.
FROM php:8.3-fpm-alpine AS php
RUN apk add --no-cache icu-libs libzip postgresql-libs libpng libjpeg-turbo freetype \
 && apk add --no-cache --virtual .build-deps $PHPIZE_DEPS icu-dev libzip-dev postgresql-dev libpng-dev libjpeg-turbo-dev freetype-dev \
 && docker-php-ext-configure gd --with-jpeg --with-freetype \
 && docker-php-ext-install intl zip pdo_pgsql pcntl bcmath gd opcache \
 && apk del .build-deps \
 && cp "$PHP_INI_DIR/php.ini-production" "$PHP_INI_DIR/php.ini"
WORKDIR /var/www/backend

FROM php AS app
COPY docker/php/zz-workers.conf /usr/local/etc/php-fpm.d/zz-workers.conf
COPY --from=composer:2 /usr/bin/composer /usr/bin/composer
COPY backend/composer.json backend/composer.lock ./
RUN composer install --no-dev --no-scripts --no-autoloader --prefer-dist --no-interaction
COPY backend/ ./
# No scripts: they would boot the app without its settings. Packages are discovered at start.
RUN composer dump-autoload --optimize --no-scripts \
 && mkdir -p storage/app/public storage/framework/cache storage/framework/sessions storage/framework/views storage/logs bootstrap/cache \
 && chown -R www-data:www-data storage bootstrap/cache
USER www-data
CMD ["sh", "-c", "php artisan package:discover && php artisan config:cache && php artisan route:cache && exec php-fpm"]

FROM node:22-alpine AS frontend
RUN npm install -g pnpm@12
WORKDIR /src
COPY frontend/ ./
# The public website's own address, for search engines (canonical links and the sitemap).
ARG SITE_URL=""
RUN pnpm install --frozen-lockfile && SITE_URL="$SITE_URL" pnpm build

FROM caddy:2-alpine AS web
COPY docker/prod/Caddyfile /etc/caddy/Caddyfile
COPY backend/public/index.php /var/www/backend/public/index.php
COPY --from=frontend /src/apps/customer/dist /srv/customer
COPY --from=frontend /src/apps/dashboard/dist /srv/dashboard
COPY --from=frontend /src/apps/platform/dist /srv/platform
COPY --from=frontend /src/apps/website/dist /srv/website
