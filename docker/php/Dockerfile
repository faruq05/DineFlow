FROM php:8.3-fpm-alpine
RUN apk add --no-cache git unzip icu-libs libzip postgresql-libs libpng libjpeg-turbo freetype \
 && apk add --no-cache --virtual .build-deps $PHPIZE_DEPS icu-dev libzip-dev postgresql-dev libpng-dev libjpeg-turbo-dev freetype-dev \
 && docker-php-ext-configure gd --with-jpeg --with-freetype \
 && docker-php-ext-install intl zip pdo_pgsql pcntl bcmath gd \
 && apk del .build-deps
COPY --from=composer:2 /usr/bin/composer /usr/bin/composer
WORKDIR /var/www/backend
COPY zz-workers.conf /usr/local/etc/php-fpm.d/zz-workers.conf
