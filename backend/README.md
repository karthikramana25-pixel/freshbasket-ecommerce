# SK Organics API

Express and PostgreSQL REST API for FreshBasket. Product/order data, account authentication, server-calculated pricing, COD, and Razorpay checkout use PostgreSQL as the source of truth.

## Setup

Requirements: Node.js 20 or newer and PostgreSQL 13 or newer.

1. Create a PostgreSQL database named `sk_organics`.
2. Copy `.env.example` to `.env` and set `DATABASE_URL`, `CORS_ORIGINS`, and a random `SESSION_SECRET` of at least 32 characters.
3. From `backend/`, install dependencies and create/seed the schema:

```bash
npm install
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f database/schema.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f database/seed.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f database/migrations/001_authentication.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f database/migrations/002_razorpay_payments.sql
npm run dev
```

The API listens at `http://localhost:4000`. The additive migration creates `users` and PostgreSQL session storage without altering product or order data. `schema.sql` defines catalog/order tables and constraints; `seed.sql` matches the six frontend products and creates `HARVEST20` at 20%.

## Files

- `src/app.js`: Express configuration, CORS, JSON parser, API mounts, and error handling.
- `src/server.js`: environment validation, database startup check, listener, and graceful shutdown.
- `src/config/env.js`, `src/config/db.js`: dotenv configuration and the `pg` pool.
- `src/config/session.js`: PostgreSQL-backed sessions and secure cookie settings.
- `src/auth/`: authentication routes, validation, controller, service, CSRF middleware, and session protection.
- `src/routes/`: health, category, product, and order route definitions.
- `src/controllers/`: HTTP request/response handlers.
- `src/services/`: product lookup, pricing, and transactional order logic.
- `src/payments/`: server-created Razorpay orders, payment signature checks, webhook processing, reservation expiry, and late-payment refunds.
- `src/models/`: parameterized PostgreSQL statements.
- `src/middleware/`: payload/ID validation, async forwarding, and error formatting.
- `database/schema.sql`, `database/seed.sql`: schema and sample data.
- `test/`: database-independent validation/pricing tests and guarded PostgreSQL integration tests.

## API

Successful responses are wrapped in `data`; failures use `error.code`, `error.message`, and optional `error.details`.

The browser requests `GET /api/auth/csrf`, then sends the returned token in `X-CSRF-Token` on register, login, and logout. Session cookies are HttpOnly and are never copied into localStorage. Passwords use Argon2id. `/api/auth/me` requires a valid, unexpired session. Login is limited to five attempts per IP per 15 minutes. Registration only creates customer accounts; no administrator credentials are created. Same-origin requests are allowed using the forwarded host/protocol; `CORS_ORIGINS` is only for additional origins such as Vite development.

```text
GET  /api/health
GET  /api/auth/csrf
POST /api/auth/register
POST /api/auth/login
POST /api/auth/logout
GET  /api/auth/me
GET  /api/categories
GET  /api/products?category=fruits&search=straw
GET  /api/products/:id
POST /api/orders
GET  /api/orders/:id
POST /api/payments/orders/:id/razorpay-order
POST /api/payments/orders/:id/verify
POST /api/payments/orders/:id/failed
GET  /api/payments/orders/:id/status
POST /api/payments/razorpay/webhook
```

Order creation accepts `cash_on_delivery` and, when Test Mode credentials are configured, `razorpay`. The backend reads current product prices, validates the coupon, and calculates every total. Razorpay order creation, callback verification, payment status, and webhooks are separate operations. Payment endpoints require the checkout CSRF token and bind orders to the signed-in customer or the guest checkout session.

The webhook endpoint reads its exact raw request bytes before the JSON parser, verifies `X-Razorpay-Signature`, and deduplicates `x-razorpay-event-id`. API and webhook secrets never appear in responses. Use Test Mode first and configure `payment.captured`, `payment.failed`, `order.paid`, and `refund.processed` webhook events.

`GET /api/health` returns HTTP 200 with `database: "connected"`, or 503 when PostgreSQL is unavailable. Product IDs match the frontend slugs. Product search is literal and case-insensitive.

### Create an order

Every order POST must include an `Idempotency-Key` header (16–128 safe characters). The same key and same normalized request replay the original order with HTTP 200 and `Idempotent-Replay: true`. Reusing a key for a different request returns 409.

```bash
curl -X POST http://localhost:4000/api/orders \
  -H 'Content-Type: application/json' \
  -H 'Idempotency-Key: 37f778e1-792b-43ef-bd17-d50ee96185bf' \
  -d '{
    "items": [
      {"productId":"tomatoes","quantity":2},
      {"productId":"spinach","quantity":1}
    ],
    "customer": {"fullName":"Meera Nair","phone":"+91 9876543210"},
    "address": {"line1":"12 Green Park Road","city":"Chennai","postalCode":"600028"},
    "deliverySlot":"Tomorrow, 7–9 am",
    "paymentMethod":"cash_on_delivery",
    "discountCode":"HARVEST20"
  }'
```

Prices and totals in a request are ignored; only product IDs and quantities are accepted. The service locks product rows with `SELECT ... FOR UPDATE` in ascending product ID order, checks active stock, gets prices from PostgreSQL, validates the coupon, and commits address/order/item snapshots plus stock reductions together.

Pricing is ₹40 delivery below a ₹499 subtotal and free delivery at/above ₹499. A valid `HARVEST20` coupon takes 20% off the full merchandise subtotal, rounded to paise. New orders have `status: "placed"`, `paymentMethod: "cash_on_delivery"`, and `paymentStatus: "pending"`; no online method can be marked successful.

### Error statuses

| Status | Codes | Meaning |
|---|---|---|
| 400 | `INVALID_JSON`, `IDEMPOTENCY_KEY_REQUIRED` | Malformed body or missing key |
| 403 | `CORS_ORIGIN_DENIED` | Browser origin is not configured |
| 404 | `ROUTE_NOT_FOUND`, `PRODUCT_NOT_FOUND`, `ORDER_NOT_FOUND` | Resource or route does not exist |
| 409 | `PRODUCT_UNAVAILABLE`, `IDEMPOTENCY_KEY_REUSED` | Stock or idempotency conflict |
| 422 | `VALIDATION_ERROR`, `INVALID_COUPON`, `PAYMENT_METHOD_UNAVAILABLE` | Request or business-rule validation failed |
| 500 | `INTERNAL_ERROR` | Unexpected server error |

## Tests

Run database-independent tests with:

```bash
npm test
```

The PostgreSQL integration test is skipped unless `TEST_DATABASE_URL` points to the dedicated `ecommerce_test` database. It applies the schema, auth migration, and seed, then tests catalog/order behavior plus duplicate registration, login, PostgreSQL session persistence, logout, protected access, and login throttling. Never point it at a development or production database. `test/auth.test.js` exercises the HTTP auth flow with an in-memory test store; production always uses PostgreSQL sessions.

```bash
$env:TEST_DATABASE_URL='postgresql://ecommerce_app:password@localhost:5433/ecommerce_test'
npm run test:integration
```

For local environments without npm, the equivalent commands are `pnpm install`, `pnpm run dev`, `pnpm test`, and `pnpm run test:integration`.
