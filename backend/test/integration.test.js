import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Pool } from 'pg';
import { createApp } from '../src/app.js';

const databaseUrl = process.env.TEST_DATABASE_URL;
const skipReason = 'Set TEST_DATABASE_URL to a dedicated PostgreSQL database whose name ends in _test.';

test('PostgreSQL REST integration', { skip: databaseUrl ? false : skipReason }, async (suite) => {
  const testConnection = new URL(databaseUrl);
  const databaseName = testConnection.pathname.slice(1);
  assert.match(databaseName, /_test$/, 'Refusing to run destructive fixtures outside a database ending in _test.');
  assert.equal(databaseName, 'ecommerce_test', 'Refusing to run destructive fixtures outside ecommerce_test.');
  if (process.env.DATABASE_URL) {
    const applicationConnection = new URL(process.env.DATABASE_URL);
    assert.notEqual(databaseName, applicationConnection.pathname.slice(1), 'TEST_DATABASE_URL must not point at DATABASE_URL.');
  }
  const pool = new Pool({ connectionString: databaseUrl });
  const schema = await readFile(new URL('../database/schema.sql', import.meta.url), 'utf8');
  const seed = await readFile(new URL('../database/seed.sql', import.meta.url), 'utf8');
  await pool.query(schema);
  await pool.query('TRUNCATE TABLE order_items, idempotency_keys, orders, addresses RESTART IDENTITY CASCADE');
  await pool.query(seed);

  const app = createApp({ databasePool: pool, corsOrigins: ['http://localhost:5173'] });
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const orderBody = {
    items: [{ productId: 'tomatoes', quantity: 2 }, { productId: 'spinach', quantity: 1 }],
    customer: { fullName: 'Meera Nair', phone: '+91 9876543210' },
    address: { line1: '12 Green Park Road', city: 'Chennai', postalCode: '600028' },
    deliverySlot: 'Tomorrow, 7–9 am',
    paymentMethod: 'cash_on_delivery',
    discountCode: 'HARVEST20',
  };
  const create = (body, key = 'integration-order-key-0001') => fetch(`${baseUrl}/api/orders`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key },
    body: JSON.stringify(body),
  });

  try {
    await suite.test('health, categories, product list, filters, and product detail', async () => {
      const health = await fetch(`${baseUrl}/api/health`);
      assert.equal(health.status, 200);
      assert.equal((await health.json()).data.database, 'connected');
      const categories = await (await fetch(`${baseUrl}/api/categories`)).json();
      assert.equal(categories.data.length, 4);
      const products = await (await fetch(`${baseUrl}/api/products`)).json();
      assert.equal(products.data.length, 6);
      const filtered = await (await fetch(`${baseUrl}/api/products?category=fruits&search=straw`)).json();
      assert.deepEqual(filtered.data.map((product) => product.id), ['strawberries']);
      const tomato = await (await fetch(`${baseUrl}/api/products/tomatoes`)).json();
      assert.equal(tomato.data.price, 85);
      assert.equal((await fetch(`${baseUrl}/api/products/no-such-product`)).status, 404);
    });

    await suite.test('invalid order quantity and unavailable online payment are rejected', async () => {
      const invalidQuantity = await create({ ...orderBody, items: [{ productId: 'tomatoes', quantity: 0 }] });
      assert.equal(invalidQuantity.status, 422);
      const onlinePayment = await create({ ...orderBody, paymentMethod: 'card' }, 'integration-order-key-0002');
      assert.equal(onlinePayment.status, 422);
      assert.equal((await onlinePayment.json()).error.code, 'PAYMENT_METHOD_UNAVAILABLE');
    });

    await suite.test('unknown products, expired coupons, and stock failures are rejected without saving an order', async () => {
      const missingProduct = await create({ ...orderBody, items: [{ productId: 'missing-product', quantity: 1 }] }, 'integration-order-key-0003');
      assert.equal(missingProduct.status, 404);
      const badCoupon = await create({ ...orderBody, discountCode: 'NOTREAL' }, 'integration-order-key-0004');
      assert.equal(badCoupon.status, 422);
      await pool.query("UPDATE products SET stock_quantity = 0 WHERE id = 'tomatoes'");
      const unavailable = await create(orderBody, 'integration-order-key-0005');
      assert.equal(unavailable.status, 409);
      assert.equal((await pool.query('SELECT count(*)::integer AS count FROM orders')).rows[0].count, 0);
      await pool.query("UPDATE products SET stock_quantity = 100 WHERE id = 'tomatoes'");
    });

    await suite.test('order uses database prices, persists snapshots, and idempotent retries do not double-decrement stock', async () => {
      const response = await create(orderBody);
      assert.equal(response.status, 201);
      const created = (await response.json()).data;
      assert.equal(created.paymentMethod, 'cash_on_delivery');
      assert.equal(created.paymentStatus, 'pending');
      assert.deepEqual(created.totals, { subtotal: 230, delivery: 40, discount: 46, total: 224 });
      assert.equal(created.items.find((item) => item.productId === 'tomatoes').unitPrice, 85);
      const replay = await create({ ...orderBody, items: [{ productId: 'tomatoes', quantity: 3 }, { productId: 'spinach', quantity: 1 }] });
      assert.equal(replay.status, 409);
      const matchingReplay = await create(orderBody);
      assert.equal(matchingReplay.status, 200);
      assert.equal(matchingReplay.headers.get('Idempotent-Replay'), 'true');
      assert.equal((await matchingReplay.json()).data.id, created.id);
      assert.equal((await pool.query("SELECT stock_quantity FROM products WHERE id = 'tomatoes'")).rows[0].stock_quantity, 98);

      await pool.query("UPDATE products SET name = 'Renamed Tomatoes', price = 999 WHERE id = 'tomatoes'");
      const history = await (await fetch(`${baseUrl}/api/orders/${created.id}`)).json();
      const snapshot = history.data.items.find((item) => item.productId === 'tomatoes');
      assert.equal(snapshot.name, 'Heirloom Tomatoes');
      assert.equal(snapshot.unitPrice, 85);
      assert.equal(history.data.address.line1, '12 Green Park Road');
      await assert.rejects(pool.query('UPDATE addresses SET line1 = $1 WHERE id = (SELECT address_id FROM orders WHERE id = $2)', ['Changed', created.id]));
    });

    await suite.test('concurrent orders cannot oversell the final unit', async () => {
      await pool.query("UPDATE products SET stock_quantity = 1 WHERE id = 'tomatoes'");
      const competingOrder = {
        ...orderBody,
        items: [{ productId: 'tomatoes', quantity: 1 }],
        discountCode: undefined,
      };
      const responses = await Promise.all([
        create(competingOrder, 'integration-concurrency-key-01'),
        create(competingOrder, 'integration-concurrency-key-02'),
      ]);
      assert.deepEqual(responses.map((response) => response.status).sort(), [201, 409]);
      assert.equal((await pool.query("SELECT stock_quantity FROM products WHERE id = 'tomatoes'")).rows[0].stock_quantity, 0);
      assert.equal((await pool.query('SELECT count(*)::integer AS count FROM orders')).rows[0].count, 2);
    });
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await pool.end();
  }
});
