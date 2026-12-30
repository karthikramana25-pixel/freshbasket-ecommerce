#!/bin/sh
set -eu

export PGPASSWORD="$APP_DB_PASSWORD"
psql --set=ON_ERROR_STOP=1 --username="$APP_DB_USER" --dbname=ecommerce \
  --file=/opt/ecommerce/database/schema.sql
psql --set=ON_ERROR_STOP=1 --username="$APP_DB_USER" --dbname=ecommerce \
  --file=/opt/ecommerce/database/seed.sql
psql --set=ON_ERROR_STOP=1 --username="$APP_DB_USER" --dbname=ecommerce \
  --file=/opt/ecommerce/database/migrations/001_authentication.sql
psql --set=ON_ERROR_STOP=1 --username="$APP_DB_USER" --dbname=ecommerce \
  --file=/opt/ecommerce/database/migrations/002_razorpay_payments.sql
