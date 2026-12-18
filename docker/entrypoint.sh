#!/usr/bin/env bash
set -euo pipefail

export PORT="${PORT:-10000}"
export APP_ENV="${APP_ENV:-production}"
export APP_TIMEZONE="${APP_TIMEZONE:-Asia/Kuala_Lumpur}"
export DB_HOST="${DB_HOST:-127.0.0.1}"
export DB_PORT="${DB_PORT:-3306}"
export DB_NAME="${DB_NAME:-teochew_2027}"
export DB_USER="${DB_USER:-teochew}"
export DB_PASS="${DB_PASS:-}"
DB_DATA_DIR="${DB_DATA_DIR:-/var/lib/mysql}"

# Bind Apache to Render's dynamic PORT
sed -ri "s/^Listen [0-9]+/Listen ${PORT}/" /etc/apache2/ports.conf
sed -ri "s/<VirtualHost \*:[0-9]+>/<VirtualHost *:${PORT}>/" /etc/apache2/sites-available/000-default.conf

# Start embedded MariaDB only when DB_HOST points locally
if [[ "$DB_HOST" == "127.0.0.1" || "$DB_HOST" == "localhost" ]]; then
  mkdir -p "$DB_DATA_DIR" /run/mysqld
  chown -R mysql:mysql "$DB_DATA_DIR" /run/mysqld

  if [[ ! -d "$DB_DATA_DIR/mysql" ]]; then
    echo "[entrypoint] Initializing MariaDB data directory at $DB_DATA_DIR..."
    mariadb-install-db --user=mysql --datadir="$DB_DATA_DIR" --auth-root-authentication-method=normal >/dev/null
  fi

  echo "[entrypoint] Starting embedded MariaDB on 127.0.0.1:${DB_PORT}..."
  mariadbd --user=mysql --datadir="$DB_DATA_DIR" --bind-address=127.0.0.1 --port="$DB_PORT" --socket=/run/mysqld/mysqld.sock &

  for i in $(seq 1 40); do
    if mariadb-admin --socket=/run/mysqld/mysqld.sock ping --silent >/dev/null 2>&1; then
      break
    fi
    sleep 0.5
  done

  if [[ "$DB_USER" != "root" ]]; then
    SAFE_PASS="${DB_PASS//\'/\'\'}"
    mariadb --socket=/run/mysqld/mysqld.sock <<-EOSQL
      CREATE DATABASE IF NOT EXISTS \`${DB_NAME}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
      CREATE USER IF NOT EXISTS '${DB_USER}'@'127.0.0.1' IDENTIFIED BY '${SAFE_PASS}';
      CREATE USER IF NOT EXISTS '${DB_USER}'@'localhost' IDENTIFIED BY '${SAFE_PASS}';
      ALTER USER '${DB_USER}'@'127.0.0.1' IDENTIFIED BY '${SAFE_PASS}';
      ALTER USER '${DB_USER}'@'localhost' IDENTIFIED BY '${SAFE_PASS}';
      GRANT ALL PRIVILEGES ON \`${DB_NAME}\`.* TO '${DB_USER}'@'127.0.0.1';
      GRANT ALL PRIVILEGES ON \`${DB_NAME}\`.* TO '${DB_USER}'@'localhost';
      FLUSH PRIVILEGES;
EOSQL
  fi
fi

# Run idempotent schema migration & initial seeding
echo "[entrypoint] Running database schema migration & seed..."
php /var/www/html/scripts/bootstrap-db.php

mkdir -p /var/www/html/storage/uploads/gallery /var/www/html/storage/logs
chown -R www-data:www-data /var/www/html/storage

echo "[entrypoint] Starting Apache on port ${PORT}..."
exec apache2-foreground
