#!/bin/sh
set -eu

export PGPASSWORD="$APP_DB_PASSWORD"
psql --set=ON_ERROR_STOP=1 --host=127.0.0.1 --username="$APP_DB_USER" --dbname=ecommerce \
  --file=/opt/ecommerce/database/schema.sql
psql --set=ON_ERROR_STOP=1 --host=127.0.0.1 --username="$APP_DB_USER" --dbname=ecommerce \
  --file=/opt/ecommerce/database/seed.sql
