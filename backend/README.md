# SK Organics API

Express and PostgreSQL REST API for the SK Organics storefront. Product/order reads and order placement use PostgreSQL as the source of truth. No authentication or payment gateway is included; the only accepted checkout method is Cash on Delivery.

## Setup

Requirements: Node.js 20 or newer and PostgreSQL 13 or newer.

1. Create a PostgreSQL database named `sk_organics`.
2. Copy `.env.example` to `.env` and set `DATABASE_URL` and `CORS_ORIGINS`.
3. From `backend/`, install dependencies and create/seed the schema:

```bash
npm install
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f database/schema.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f database/seed.sql
npm run dev
```

The API listens at `http://localhost:4000`. `schema.sql` adds categories, products, coupons, addresses, orders, order items, idempotency keys, checks, indexes, and an immutable-address trigger. `seed.sql` matches the six frontend products and creates `HARVEST20` at 20%.

## Files

- `src/app.js`: Express configuration, CORS, JSON parser, API mounts, and error handling.
- `src/server.js`: environment validation, database startup check, listener, and graceful shutdown.
- `src/config/env.js`, `src/config/db.js`: dotenv configuration and the `pg` pool.
- `src/routes/`: health, category, product, and order route definitions.
- `src/controllers/`: HTTP request/response handlers.
- `src/services/`: product lookup, pricing, and transactional order logic.
- `src/models/`: parameterized PostgreSQL statements.
- `src/middleware/`: payload/ID validation, async forwarding, and error formatting.
- `database/schema.sql`, `database/seed.sql`: schema and sample data.
- `test/`: database-independent validation/pricing tests and guarded PostgreSQL integration tests.

## API

Successful responses are wrapped in `data`; failures use `error.code`, `error.message`, and optional `error.details`.

```text
GET  /api/health
GET  /api/categories
GET  /api/products?category=fruits&search=straw
GET  /api/products/:id
POST /api/orders
GET  /api/orders/:id
```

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

The PostgreSQL integration test is skipped unless `TEST_DATABASE_URL` points to a dedicated disposable database ending in `_test`. It applies the schema/seed, truncates order fixtures, then tests all endpoints, invalid IDs/quantities, out-of-stock orders, coupon validation, transactional totals and stock, idempotency, historical snapshots, and address immutability. Never point it at a development or production database.

```bash
$env:TEST_DATABASE_URL='postgresql://postgres:password@localhost:5432/sk_organics_test'
npm run test:integration
```

For local environments without npm, the equivalent commands are `pnpm install`, `pnpm run dev`, `pnpm test`, and `pnpm run test:integration`.
