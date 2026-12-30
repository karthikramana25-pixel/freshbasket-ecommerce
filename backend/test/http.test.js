import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { createApp } from '../src/app.js';

const productRow = {
  id: 'tomatoes', name: 'Heirloom Tomatoes', category_id: 'vegetables', category_name: 'Vegetables',
  size: '500 g', note: 'Certified organic', description: 'Fresh tomatoes.', image_url: '/images/tomatoes.jpg',
  price: '85.00', stock_quantity: 100,
};

const fakePool = {
  async query(sql, values = []) {
    if (sql.includes('SELECT 1')) return { rows: [{ '?column?': 1 }], rowCount: 1 };
    if (sql.includes('FROM categories AS c')) return { rows: [{ id: 'vegetables', name: 'Vegetables', image_url: '/images/carrots.jpg', product_count: 1 }] };
    if (sql.includes('FROM products AS p') && sql.includes('WHERE p.id = $1')) {
      return { rows: values[0] === 'tomatoes' ? [productRow] : [] };
    }
    if (sql.includes('FROM products AS p')) return { rows: [productRow] };
    throw new Error(`Unexpected test SQL: ${sql}`);
  },
  async connect() { throw new Error('Invalid request should not open an order transaction.'); },
};

test('HTTP routes return health, catalog data, not-found, and validation responses', async (suite) => {
  const app = createApp({
    databasePool: fakePool,
    corsOrigins: ['http://localhost:5173'],
    sessionSecret: randomBytes(32).toString('hex'),
    paymentGateway: { keyId: '', configured: false },
  });
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  try {
    await suite.test('GET health and categories', async () => {
      const health = await fetch(`${baseUrl}/api/health`);
      assert.equal(health.status, 200);
      assert.equal((await health.json()).data.database, 'connected');
      const categories = await (await fetch(`${baseUrl}/api/categories`)).json();
      assert.equal(categories.data[0].image, '/images/carrots.jpg');
    });
    await suite.test('GET product list, filters, and detail', async () => {
      const list = await (await fetch(`${baseUrl}/api/products?category=vegetables&search=tomato`)).json();
      assert.equal(list.data[0].id, 'tomatoes');
      const detail = await (await fetch(`${baseUrl}/api/products/tomatoes`)).json();
      assert.equal(detail.data.price, 85);
      assert.equal((await fetch(`${baseUrl}/api/products/unknown`)).status, 404);
    });
    await suite.test('reject malformed orders and disallowed CORS origins', async () => {
      const sameOrigin = await fetch(`${baseUrl}/api/health`, { headers: { Origin: baseUrl } });
      assert.equal(sameOrigin.status, 200);
      assert.equal(sameOrigin.headers.get('Access-Control-Allow-Origin'), baseUrl);
      assert.equal(sameOrigin.headers.get('Access-Control-Allow-Credentials'), 'true');
      const configuredOrigin = await fetch(`${baseUrl}/api/health`, { headers: { Origin: 'http://localhost:5173' } });
      assert.equal(configuredOrigin.status, 200);
      const noKey = await fetch(`${baseUrl}/api/orders`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      assert.equal(noKey.status, 400);
      const badQuantity = await fetch(`${baseUrl}/api/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': 'http-test-order-key-0001' },
        body: JSON.stringify({ items: [{ productId: 'tomatoes', quantity: 0 }] }),
      });
      assert.equal(badQuantity.status, 422);
      const noGateway = await fetch(`${baseUrl}/api/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': 'http-razorpay-order-key-01' },
        body: JSON.stringify({ paymentMethod: 'razorpay' }),
      });
      assert.equal(noGateway.status, 503, 'online checkout is unavailable until server credentials are configured');
      const denied = await fetch(`${baseUrl}/api/health`, { headers: { Origin: 'https://not-allowed.example' } });
      assert.equal(denied.status, 403);
    });
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
