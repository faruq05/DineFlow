FROM php:8.3-fpm-alpine
RUN apk add --no-cache git unzip icu-libs libzip postgresql-libs \
 && apk add --no-cache --virtual .build-deps $PHPIZE_DEPS icu-dev libzip-dev postgresql-dev \
 && docker-php-ext-install intl zip pdo_pgsql pcntl bcmath \
 && apk del .build-deps
COPY --from=composer:2 /usr/bin/composer /usr/bin/composer
WORKDIR /var/www/backend
