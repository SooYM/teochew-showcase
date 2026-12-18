# Stage 1: Build React + TypeScript + Tailwind v4 frontend and copy ONNX Runtime WASM
FROM node:20-alpine AS frontend-builder
WORKDIR /build/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN mkdir -p /build/public/ort \
    && npm run build \
    && cp node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded*.mjs /build/public/ort/ \
    && cp node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded*.wasm /build/public/ort/

# Stage 2: Production PHP 8.2 + Apache + MariaDB (supports both embedded MariaDB and external MySQL)
FROM php:8.2-apache

RUN apt-get update && apt-get install -y --no-install-recommends \
      mariadb-server \
      mariadb-client \
      libpng-dev \
      libjpeg62-turbo-dev \
      libwebp-dev \
      libonig-dev \
      libcurl4-openssl-dev \
      ca-certificates \
    && docker-php-ext-configure gd --with-jpeg --with-webp \
    && docker-php-ext-install -j"$(nproc)" pdo_mysql gd mbstring curl \
    && a2enmod rewrite headers \
    && rm -rf /var/lib/apt/lists/*

# Configure Apache DocumentRoot to /var/www/html/public with .htaccess support
ENV APACHE_DOCUMENT_ROOT=/var/www/html/public
RUN sed -ri -e 's!/var/www/html!${APACHE_DOCUMENT_ROOT}!g' /etc/apache2/sites-available/*.conf \
    && sed -ri -e 's!/var/www/!${APACHE_DOCUMENT_ROOT}!g' /etc/apache2/apache2.conf /etc/apache2/conf-available/*.conf \
    && printf '<Directory /var/www/html/public>\n    AllowOverride All\n    Require all granted\n</Directory>\n' > /etc/apache2/conf-available/teochew.conf \
    && a2enconf teochew

# Production PHP upload & error settings
RUN printf 'display_errors=Off\nlog_errors=On\nerror_log=/dev/stderr\nupload_max_filesize=16M\npost_max_size=20M\nmemory_limit=256M\n' > /usr/local/etc/php/conf.d/teochew.ini

WORKDIR /var/www/html
COPY backend/ ./backend/
COPY database/ ./database/
COPY public/ ./public/
COPY scripts/ ./scripts/
COPY --from=frontend-builder /build/public/app.html ./public/app.html
COPY --from=frontend-builder /build/public/assets/ ./public/assets/
COPY --from=frontend-builder /build/public/ort/ ./public/ort/
COPY docker/entrypoint.sh /usr/local/bin/entrypoint.sh

RUN sed -i 's/\r$//' /usr/local/bin/entrypoint.sh \
    && chmod +x /usr/local/bin/entrypoint.sh \
    && mkdir -p /var/www/html/storage/uploads/gallery /var/www/html/storage/uploads/event_photos /var/www/html/storage/logs /run/mysqld \
    && chown -R www-data:www-data /var/www/html/storage \
    && chown -R mysql:mysql /run/mysqld

EXPOSE 10000
ENTRYPOINT ["/usr/local/bin/entrypoint.sh"]
