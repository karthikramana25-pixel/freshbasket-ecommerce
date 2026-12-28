#!/bin/sh
set -eu

# The official PostgreSQL image sources this file during first-time init.
psql --set=ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
  --set=app_user="$APP_DB_USER" \
  --set=app_password="$APP_DB_PASSWORD" <<'SQL'
CREATE ROLE :"app_user" LOGIN PASSWORD :'app_password';
CREATE DATABASE ecommerce OWNER :"app_user";
CREATE DATABASE ecommerce_test OWNER :"app_user";
SQL
