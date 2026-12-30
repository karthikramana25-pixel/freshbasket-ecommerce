import { createHmac, timingSafeEqual } from 'node:crypto';
import { AppError } from '../middleware/appError.js';

function requireConfig(keyId, keySecret) {
  if (!keyId || !keySecret) {
    throw new AppError(503, 'PAYMENTS_UNAVAILABLE', 'Online payments are not configured. Choose Cash on Delivery or try again later.');
  }
}

async function razorpayRequest(path, { keyId, keySecret, fetchImpl, method = 'GET', body, headers = {} }) {
  requireConfig(keyId, keySecret);
  let response;
  try {
    response = await fetchImpl(`https://api.razorpay.com/v1${path}`, {
      method,
      headers: {
        Authorization: `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString('base64')}`,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...headers,
      },
      signal: AbortSignal.timeout(15_000),
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
  } catch {
    throw new AppError(502, 'PAYMENT_PROVIDER_UNAVAILABLE', 'Payment service is temporarily unavailable. Please retry.');
  }
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new AppError(502, 'PAYMENT_PROVIDER_ERROR', 'The payment provider could not complete the request. Please retry.');
  }
  return payload;
}

export function createRazorpayGateway({ keyId, keySecret, webhookSecret, fetchImpl = fetch } = {}) {
  return {
    get keyId() { return keyId || ''; },
    get configured() { return Boolean(keyId && keySecret && webhookSecret); },
    async createOrder({ amountPaise, receipt, internalOrderId }) {
      return razorpayRequest('/orders', {
        keyId, keySecret, fetchImpl, method: 'POST',
        body: {
          amount: amountPaise,
          currency: 'INR',
          receipt,
          notes: { freshbasket_order_id: internalOrderId },
        },
      });
    },
    async fetchPayment(paymentId) {
      return razorpayRequest(`/payments/${encodeURIComponent(paymentId)}`, { keyId, keySecret, fetchImpl });
    },
    async refundPayment(paymentId, { amountPaise, idempotencyKey }) {
      return razorpayRequest(`/payments/${encodeURIComponent(paymentId)}/refund`, {
        keyId, keySecret, fetchImpl, method: 'POST',
        headers: { 'X-Refund-Idempotency': idempotencyKey },
        body: { amount: amountPaise, notes: { reason: 'FreshBasket payment reservation expired' } },
      });
    },
    async fetchRefund(refundId) {
      return razorpayRequest(`/refunds/${encodeURIComponent(refundId)}`, { keyId, keySecret, fetchImpl });
    },
    verifyCheckoutSignature({ orderId, paymentId, signature }) {
      if (!keySecret || typeof signature !== 'string' || !/^[a-f\d]{64}$/i.test(signature)) return false;
      const expected = createHmac('sha256', keySecret).update(`${orderId}|${paymentId}`).digest();
      const received = Buffer.from(signature, 'hex');
      return received.length === expected.length && timingSafeEqual(received, expected);
    },
    verifyWebhookSignature(rawBody, signature) {
      if (!webhookSecret || !Buffer.isBuffer(rawBody) || typeof signature !== 'string' || !/^[a-f\d]{64}$/i.test(signature)) return false;
      const expected = createHmac('sha256', webhookSecret).update(rawBody).digest();
      const received = Buffer.from(signature, 'hex');
      return received.length === expected.length && timingSafeEqual(received, expected);
    },
  };
}
