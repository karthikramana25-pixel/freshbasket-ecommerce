import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateLineTotal, calculateOrderTotals } from '../src/services/pricingService.js';
import { validateCreateOrder } from '../src/middleware/validateRequest.js';

const validOrder = {
  items: [{ productId: 'tomatoes', quantity: 2 }, { productId: 'spinach', quantity: 1 }],
  customer: { fullName: 'Meera Nair', phone: '+91 9876543210' },
  address: { line1: '12 Green Park Road', city: 'Chennai', postalCode: '600028' },
  deliverySlot: 'Tomorrow, 7–9 am',
  paymentMethod: 'cash_on_delivery',
  discountCode: 'HARVEST20',
};

function validate(body = validOrder, headers = { 'idempotency-key': 'test-order-key-0001' }) {
  const request = {
    body,
    get: (name) => headers[name.toLowerCase()],
  };
  let error;
  validateCreateOrder(request, {}, (nextError) => { error = nextError; });
  return { request, error };
}

test('valid order input is normalized and sorted without accepting prices', () => {
  const { request, error } = validate();
  assert.equal(error, undefined);
  assert.deepEqual(request.validatedOrder.items, [
    { productId: 'spinach', quantity: 1 },
    { productId: 'tomatoes', quantity: 2 },
  ]);
  assert.equal(request.validatedOrder.customer.phone, '+919876543210');
  assert.equal(request.validatedOrder.discountCode, 'HARVEST20');
  assert.equal('price' in request.validatedOrder.items[0], false);
});

test('order validation rejects zero, fractional, and out-of-range quantities', () => {
  for (const quantity of [0, 1.5, 100]) {
    const { error } = validate({ ...validOrder, items: [{ productId: 'tomatoes', quantity }] });
    assert.equal(error?.code, 'VALIDATION_ERROR');
    assert.equal(error?.status, 422);
  }
});

test('order validation rejects repeated product IDs', () => {
  const { error } = validate({ ...validOrder, items: [{ productId: 'tomatoes', quantity: 1 }, { productId: 'tomatoes', quantity: 2 }] });
  assert.equal(error?.code, 'VALIDATION_ERROR');
  assert.match(error.details.map((detail) => detail.message).join(' '), /only once/);
});

test('order validation requires an idempotency key and supports COD or Razorpay', () => {
  const missingKey = validate(validOrder, {});
  assert.equal(missingKey.error?.code, 'IDEMPOTENCY_KEY_REQUIRED');
  const onlinePayment = validate({ ...validOrder, paymentMethod: 'card' });
  assert.equal(onlinePayment.error?.code, 'PAYMENT_METHOD_UNAVAILABLE');
  assert.equal(validate({ ...validOrder, paymentMethod: 'razorpay' }).error, undefined);
});

test('order totals match the storefront rule using server prices', () => {
  const totals = calculateOrderTotals([
    { unitPrice: '170.00', quantity: 1 },
    { unitPrice: '60.00', quantity: 1 },
    { unitPrice: '180.00', quantity: 1 },
  ], '20.00');
  assert.deepEqual(totals, { subtotal: '410.00', deliveryFee: '40.00', discountAmount: '82.00', total: '368.00' });
});

test('delivery becomes free at ₹499 and line totals use integer minor units', () => {
  assert.deepEqual(calculateOrderTotals([{ unitPrice: '499.00', quantity: 1 }]), {
    subtotal: '499.00', deliveryFee: '0.00', discountAmount: '0.00', total: '499.00',
  });
  assert.equal(calculateLineTotal('0.35', 3), '1.05');
});
