# FreshBasket EC2 deployment

This repository contains the React storefront and Express/PostgreSQL API, plus a three-container Docker deployment for a small Amazon Linux 2023 EC2 instance. The storefront keeps its mock product catalog and localStorage cart; checkout sends order and payment requests to the API. The API calculates final order amounts from PostgreSQL prices.

## Container architecture

```text
Internet :80 (redirect) / :443 (HTTPS)
    |
    v
frontend (Nginx + Vite production build)
    | /api/* proxy over private Compose network
    v
backend (Express :3000) ----> database (PostgreSQL :5432)
                                  |-- ecommerce
                                  `-- ecommerce_test
```

Only the Nginx service publishes host ports (`80:80` and `443:443`). HTTP redirects to HTTPS. The API and database use the private Compose network and have no host port mapping. PostgreSQL stores its data in the named `ecommerce_pgdata` volume. Both app databases are created on the first start; the app schema and seed data are loaded into `ecommerce` only. The test suite builds its own schema and fixtures in `ecommerce_test`.

The three services have health checks and restart policies. Memory limits are 128 MB for Nginx, 512 MB for the API, and 512 MB for PostgreSQL. Build images one at a time on the 1.9 GB host to keep peak memory use down.

## Files

- `docker-compose.yml`: services, private network, persistent volume, health checks, environment wiring, and resource limits.
- `frontend/Dockerfile`, `frontend/nginx.conf`: production Vite build and Nginx HTTPS SPA/API proxy.
- `deploy/certs/`: ignored certificate mount; provide `fullchain.pem` and `privkey.pem` on the deployment host.
- `backend/Dockerfile`: production-only dependencies and Express process.
- `deploy/postgres/`: first-boot creation of the app role/databases and app schema/seed.
- `.env.example`: required variable names and placeholders; never put real credentials here.
- `.gitignore`: excludes environment files, dependencies, build output, logs, and local SQL dumps.

## Environment variables

Copy `.env.example` to `.env` and set:

| Variable | Purpose |
| --- | --- |
| `POSTGRES_ADMIN_USER` | PostgreSQL bootstrap administrator. |
| `POSTGRES_ADMIN_PASSWORD` | Bootstrap administrator password. |
| `APP_DB_USER` | Restricted app role used by the API and integration tests. |
| `APP_DB_PASSWORD` | App role password. |
| `CORS_ORIGINS` | Optional comma-separated extra browser origins, mainly for local Vite development. Leave blank on EC2; the public same-origin Nginx site is allowed automatically, so a changing public IP is not needed here. |
| `SESSION_SECRET` | At least 32 random characters used to sign session cookies. |
| `COOKIE_SECURE` | Keep `true` for the HTTPS deployment so session cookies are marked Secure. |
| `RAZORPAY_KEY_ID` | Razorpay Test Mode API key ID; the backend returns it to Checkout as a public identifier. |
| `RAZORPAY_KEY_SECRET` | Razorpay Test Mode API secret; backend only. |
| `RAZORPAY_WEBHOOK_SECRET` | Webhook signing secret configured in Razorpay; backend only and separate from the API secret. |

Use long random hexadecimal database passwords so URL construction for `DATABASE_URL` and `TEST_DATABASE_URL` does not need special-character escaping. Generate `SESSION_SECRET` with `openssl rand -hex 32` on EC2. Leave `CORS_ORIGINS` blank on EC2; Nginx forwards the request host and protocol so Express recognizes the current public origin without a fixed IP. Do not commit `.env`, paste credentials into Git, or place SSH keys in the repository. On EC2, set permissions with `chmod 600 .env`.

## Local preparation (Windows PowerShell)

From the project directory, make the environment file and edit its placeholder passwords:

```powershell
Copy-Item .env.example .env
notepad .env
docker compose config -q
```

The compose config command checks interpolation and syntax. When Docker is available locally, start/build in sequence:

```powershell
docker compose pull database
docker compose build backend
docker compose build frontend
docker compose up -d
docker compose ps
curl.exe -kfsS https://localhost/api/health
curl.exe -kfsS https://localhost/api/products
```

The local Compose frontend also needs certificate files at `deploy/certs/fullchain.pem` and `deploy/certs/privkey.pem` before it can start.

The schema and seed scripts run only when PostgreSQL initializes an empty volume. Restarting the containers preserves data. Do not run `docker compose down -v` unless you intentionally want to destroy the persistent database volume.

Authentication uses the additive migration in `backend/database/migrations/001_authentication.sql`. The init script applies it on a fresh PostgreSQL volume. For an already initialized deployment, apply it from the repository before restarting the backend; it only creates the auth tables and index:

```bash
docker compose exec -T database sh -lc 'psql -v ON_ERROR_STOP=1 -U "$APP_DB_USER" -d ecommerce' < backend/database/migrations/001_authentication.sql
```

The payment migration is also applied automatically on a fresh volume. For an existing volume, apply `002_razorpay_payments.sql` before rebuilding/restarting the backend using the command in the deployment section below.

The session table is PostgreSQL-backed. Cookies are HttpOnly and SameSite=Lax; HTTPS requests get Secure automatically behind the Nginx proxy. Login and registration use a session-bound CSRF token. The Vite dev server proxies `/api` to `http://127.0.0.1:4000` by default; override with `VITE_API_PROXY` if the backend uses another local port.

## Push to a private GitHub repository

The GitHub repository for this project is public. From PowerShell in `E:\ecommerce-project`:

```powershell
git init
git branch -M main
git add .
git status --short
git check-ignore .env
git commit -m "Prepare Docker deployment"
git remote add origin https://github.com/karthikramana25-pixel/freshbasket-ecommerce.git
git push -u origin main
```

Check that `.env` is absent from `git status` before committing. Because this repository is public, EC2 can clone it over HTTPS without repository credentials.

## EC2 deployment (Amazon Linux 2023)

These commands are for you to run after you connect to EC2. This project setup does not connect to or change an EC2 instance. In the EC2 security group, allow inbound TCP 22 only from your current IP and TCP 80 from intended users. Do not add inbound rules for 3000 or 5432. Add 443 only after TLS has been configured.

### Install Docker Engine and Compose

```bash
sudo dnf update -y
sudo dnf install -y docker git curl
sudo systemctl enable --now docker
sudo usermod -aG docker ec2-user
exit
```

Reconnect over SSH so the `docker` group takes effect, then install the pinned Compose CLI plugin in the ec2-user account:

```bash
docker version
mkdir -p "$HOME/.docker/cli-plugins"
ARCH="$(uname -m)"
case "$ARCH" in
  x86_64|aarch64) ;;
  *) echo "Unsupported architecture: $ARCH"; exit 1 ;;
esac
curl -fsSL "https://github.com/docker/compose/releases/download/v2.39.3/docker-compose-linux-${ARCH}" \
  -o "$HOME/.docker/cli-plugins/docker-compose"
chmod 700 "$HOME/.docker/cli-plugins/docker-compose"
docker compose version
docker buildx version
```

AL2023 provides Docker Engine through its package manager. Compose is installed as a user CLI plugin, pinned to a version compatible with the Buildx version commonly supplied by AL2023’s Docker package. Check `docker buildx version` before building. [AWS AL2023 Docker installation reference](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/install-docker.html) · [Docker Compose manual plugin installation](https://docs.docker.com/compose/install/linux/) · [AL2023 Compose/Buildx compatibility discussion](https://github.com/amazonlinux/amazon-linux-2023/issues/1032).

### Clone and configure

```bash
git clone https://github.com/karthikramana25-pixel/freshbasket-ecommerce.git
cd freshbasket-ecommerce
cp .env.example .env
umask 077
nano .env
chmod 600 .env
docker compose config -q
```

Set unique, long hexadecimal values for both passwords. Leave `CORS_ORIGINS` blank on EC2; do not pin it to the EC2 public IP. Set `COOKIE_SECURE=true`. HTTPS needs a valid certificate for a DNS name; point that name to the EC2 instance and put the certificate files at `deploy/certs/fullchain.pem` and `deploy/certs/privkey.pem` before starting Compose. A certificate for a DNS name continues to work when the instance IP changes, as long as DNS is updated. An Elastic IP can avoid changing the DNS target. Configure Razorpay Test Mode credentials only until the full test plan passes. Keep database, session, API-secret, and webhook-secret values private. Do not use a development or production database URL from another environment: Compose creates its own PostgreSQL container and constructs both URLs for this deployment.

For an initial Let's Encrypt certificate on Amazon Linux 2023, make sure the DNS A record for your domain points to this instance and inbound TCP 80 and 443 are allowed in the EC2 security group. Run Certbot standalone while the frontend is stopped:

```bash
sudo dnf install -y certbot
docker compose stop frontend
sudo certbot certonly --standalone -d shop.example.com -m you@example.com --agree-tos --no-eff-email
mkdir -p deploy/certs
sudo cp /etc/letsencrypt/live/shop.example.com/fullchain.pem deploy/certs/fullchain.pem
sudo cp /etc/letsencrypt/live/shop.example.com/privkey.pem deploy/certs/privkey.pem
sudo chown "$USER":"$USER" deploy/certs/fullchain.pem deploy/certs/privkey.pem
chmod 600 deploy/certs/privkey.pem
```

Replace the example domain and email. The certificate and private key stay on EC2 and are ignored by Git. Renew certificates with Certbot and copy the renewed files back into `deploy/certs` before restarting the frontend.

### Build sequentially and start

```bash
docker compose pull database
docker compose build backend
docker compose build frontend
docker compose up -d database
docker compose ps
```

When updating an existing deployment with persistent PostgreSQL data, apply the additive payment migration once before recreating the backend. The database container has the repository SQL mounted read-only and the restricted app credentials in its environment:

```bash
docker compose up -d --wait database
docker compose exec -T database sh -lc 'export PGPASSWORD="$APP_DB_PASSWORD"; psql --set=ON_ERROR_STOP=1 --username="$APP_DB_USER" --dbname=ecommerce --file=/opt/ecommerce/database/migrations/002_razorpay_payments.sql'
docker compose up -d --force-recreate backend frontend
```

The migration is safe to re-run and does not delete existing orders or catalog data. New empty database volumes apply it automatically through the initialization script.

Then check public and internal service health:

```bash
curl -fsS https://127.0.0.1/api/health --insecure
curl -fsS https://127.0.0.1/api/categories --insecure
curl -fsS https://127.0.0.1/api/products --insecure
docker compose exec database sh -lc 'pg_isready -U "$POSTGRES_USER" -d postgres'
docker compose logs --tail=100 database backend frontend
```

Open `https://shop.example.com/` in a browser, replacing the example with your certificate-backed domain. Deep links such as `/products` are served by Nginx’s SPA fallback. `/api/*` is proxied internally to Express. Requests to HTTP port 80 redirect to HTTPS.

## Razorpay Test Mode

1. In the [Razorpay Standard Checkout integration guide](https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/integration-steps/), switch the Dashboard to **Test Mode** and create API keys. Put the key ID and key secret in the backend `.env` variables above. Do not create `VITE_` payment variables or put the API secret in frontend files.
2. Configure a webhook at `https://shop.example.com/api/payments/razorpay/webhook`. Subscribe to `payment.captured`, `payment.failed`, `order.paid`, and `refund.processed`. Set a webhook secret and copy that exact value into `RAZORPAY_WEBHOOK_SECRET` in `.env`.
3. Recreate the backend after setting the variables: `docker compose up -d --force-recreate backend frontend`.
4. Use Razorpay Test Mode Checkout methods and test credentials from its integration guide. The app only shows success after backend signature verification and confirmation that the payment is captured; webhooks provide the asynchronous recovery path.
5. Use the provider’s documented failure test flow. Retry creates another Razorpay provider order under the same FreshBasket order while its 15-minute inventory reservation is active.

The backend stores provider order/payment references and webhook event IDs, never card details. Razorpay order amounts come from the server-calculated INR total converted to paise. Failed or expired reservations restore stock once. A captured payment that arrives after stock was released is marked for refund and sent through Razorpay’s refund API; it stays pending until Razorpay confirms processing. COD keeps its existing immediate stock decrement flow.

Switch to Live Mode only after separate approval and end-to-end testing. Replace test credentials only in the backend environment, verify webhook configuration, and recreate the backend. Never mix test and live keys.

## Test the PostgreSQL integration suite

The suite’s `TEST_DATABASE_URL` is explicitly `ecommerce_test`; it refuses to run unless the database name is exactly `ecommerce_test` and different from `DATABASE_URL`. It applies schema and fixtures, truncates test orders, and tests endpoints, validation, coupon handling, inventory, snapshots, idempotency, and concurrent last-unit purchases.

Run only after Compose reports the services healthy. Integration setup and destructive fixtures are guarded to the isolated `ecommerce_test` database:

```bash
docker compose exec -T backend node test/integration.test.js
```

This uses the dedicated container database `ecommerce_test`; it does not run against `ecommerce`.

## Routine operations and data safety

```bash
docker compose ps
docker compose logs -f backend
docker compose restart
docker compose stop
docker compose start
```

`docker compose down` removes containers and network but preserves `ecommerce_pgdata`. Never use `docker compose down -v` for routine shutdown. Back up the app database before maintenance:

```bash
docker compose exec -T database sh -c 'pg_dump -U "$APP_DB_USER" ecommerce' > "ecommerce-$(date +%F-%H%M%S).sql"
```

Keep backups outside the repository and protect them as sensitive data. The frontend uses its mock catalog and localStorage cart; checkout and customer authentication use the same-origin API. Run the PostgreSQL integration suite only against `ecommerce_test` before enabling Razorpay Test Mode.

## Verification status

Docker images and containers must be built and checked in an environment with Docker Engine. No EC2 deployment is performed by this preparation. The exact commands above verify Compose configuration, application health, API routes, database readiness, and PostgreSQL integration behavior after you run them.
