import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac, randomBytes } from 'node:crypto';
import { createRazorpayGateway } from '../src/payments/razorpayGateway.js';

test('Razorpay order requests use backend-calculated paise, INR, and server-side credentials', async () => {
  const keySecret = randomBytes(32).toString('hex');
  let captured;
  const gateway = createRazorpayGateway({
    keyId: 'rzp_test_public_id',
    keySecret,
    webhookSecret: randomBytes(32).toString('hex'),
    fetchImpl: async (url, options) => {
      captured = { url, options };
      return new Response(JSON.stringify({ id: 'order_test_123', amount: 22400, currency: 'INR' }), { status: 200 });
    },
  });
  const result = await gateway.createOrder({ amountPaise: 22400, receipt: 'payment-attempt-1', internalOrderId: 'internal-order-1' });
  assert.equal(result.amount, 22400);
  assert.equal(captured.url, 'https://api.razorpay.com/v1/orders');
  assert.equal(JSON.parse(captured.options.body).currency, 'INR');
  assert.equal(JSON.parse(captured.options.body).amount, 22400);
  assert.equal(JSON.parse(captured.options.body).notes.freshbasket_order_id, 'internal-order-1');
  assert.equal(captured.options.headers.Authorization, `Basic ${Buffer.from(`rzp_test_public_id:${keySecret}`).toString('base64')}`);
  assert.equal(gateway.keyId, 'rzp_test_public_id');
  assert.equal(JSON.stringify(result).includes(keySecret), false);
});

test('checkout signature verification accepts only the correct HMAC', () => {
  const secret = randomBytes(32).toString('hex');
  const gateway = createRazorpayGateway({ keyId: 'test', keySecret: secret, webhookSecret: randomBytes(32).toString('hex') });
  const orderId = 'order_test_123';
  const paymentId = 'pay_test_456';
  const signature = createHmac('sha256', secret).update(`${orderId}|${paymentId}`).digest('hex');
  assert.equal(gateway.verifyCheckoutSignature({ orderId, paymentId, signature }), true);
  assert.equal(gateway.verifyCheckoutSignature({ orderId, paymentId, signature: '0'.repeat(64) }), false);
  assert.equal(gateway.verifyCheckoutSignature({ orderId, paymentId, signature: 'bad' }), false);
});

test('webhook signature verification uses the exact raw body bytes', () => {
  const secret = randomBytes(32).toString('hex');
  const gateway = createRazorpayGateway({ keyId: 'test', keySecret: randomBytes(32).toString('hex'), webhookSecret: secret });
  const raw = Buffer.from('{"event":"payment.captured","amount":22400}\n');
  const signature = createHmac('sha256', secret).update(raw).digest('hex');
  assert.equal(gateway.verifyWebhookSignature(raw, signature), true);
  assert.equal(gateway.verifyWebhookSignature(Buffer.from(raw.toString().trim()), signature), false);
  assert.equal(gateway.verifyWebhookSignature(raw, 'bad'), false);
});

test('Razorpay errors do not leak provider response details', async () => {
  const gateway = createRazorpayGateway({
    keyId: 'test', keySecret: randomBytes(32).toString('hex'), webhookSecret: randomBytes(32).toString('hex'),
    fetchImpl: async () => new Response(JSON.stringify({ error: { description: 'private provider detail' } }), { status: 401 }),
  });
  await assert.rejects(gateway.fetchPayment('pay_test_123'), (error) => {
    assert.equal(error.code, 'PAYMENT_PROVIDER_ERROR');
    assert.equal(error.message.includes('private provider detail'), false);
    return true;
  });
});
