import { AppError } from './appError.js';
import { requireCsrf } from '../auth/auth.middleware.js';

const DELIVERY_SLOTS = new Set(['Tomorrow, 7–9 am', 'Tomorrow, 6–8 pm']);
const PAYMENT_METHODS = new Set(['cash_on_delivery', 'razorpay']);
const ID_PATTERN = /^[a-z0-9-]{1,60}$/;
const IDEMPOTENCY_PATTERN = /^[A-Za-z0-9._:-]{16,128}$/;

function fail(details) {
  throw new AppError(422, 'VALIDATION_ERROR', 'Request validation failed.', details);
}

function cleanText(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function normalizePhone(value) {
  const digits = value.replace(/\D/g, '');
  const local = digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits;
  return `+91${local}`;
}

export function validateProductQuery(request, response, next) {
  const { category, search } = request.query;
  if (category != null && (typeof category !== 'string' || !ID_PATTERN.test(category))) {
    return next(new AppError(422, 'VALIDATION_ERROR', 'category must be a valid category slug.'));
  }
  if (search != null && (typeof search !== 'string' || search.trim().length > 100)) {
    return next(new AppError(422, 'VALIDATION_ERROR', 'search must be 100 characters or fewer.'));
  }
  next();
}

export function validateProductId(request, response, next) {
  if (!ID_PATTERN.test(request.params.id)) {
    return next(new AppError(422, 'VALIDATION_ERROR', 'Product id is invalid.'));
  }
  next();
}

export function validateOrderId(request, response, next) {
  const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  if (!uuidPattern.test(request.params.id)) {
    return next(new AppError(422, 'VALIDATION_ERROR', 'Order id must be a UUID.'));
  }
  next();
}

export function validateCreateOrder(request, response, next) {
  try {
    const key = request.get('Idempotency-Key')?.trim();
    if (!key || !IDEMPOTENCY_PATTERN.test(key)) {
      throw new AppError(400, 'IDEMPOTENCY_KEY_REQUIRED', 'Send an Idempotency-Key header containing 16 to 128 safe characters.');
    }

    const body = request.body && typeof request.body === 'object' && !Array.isArray(request.body) ? request.body : {};
    const details = [];
    const rawItems = body.items;
    if (!Array.isArray(rawItems) || rawItems.length < 1 || rawItems.length > 20) {
      details.push({ field: 'items', message: 'Provide between 1 and 20 product items.' });
    }

    const items = [];
    const seenIds = new Set();
    if (Array.isArray(rawItems)) {
      rawItems.forEach((item, index) => {
        const productId = cleanText(item?.productId);
        const quantity = item?.quantity;
        if (!ID_PATTERN.test(productId)) details.push({ field: `items[${index}].productId`, message: 'Product id is invalid.' });
        if (!Number.isInteger(quantity) || quantity < 1 || quantity > 99) details.push({ field: `items[${index}].quantity`, message: 'Quantity must be an integer from 1 to 99.' });
        if (seenIds.has(productId)) details.push({ field: `items[${index}].productId`, message: 'Each product may appear only once.' });
        seenIds.add(productId);
        if (ID_PATTERN.test(productId) && Number.isInteger(quantity) && quantity >= 1 && quantity <= 99) items.push({ productId, quantity });
      });
    }

    const customer = body.customer && typeof body.customer === 'object' ? body.customer : {};
    const fullName = cleanText(customer.fullName);
    const phoneInput = cleanText(customer.phone);
    const phoneDigits = phoneInput.replace(/\D/g, '');
    const localPhone = phoneDigits.length === 12 && phoneDigits.startsWith('91') ? phoneDigits.slice(2) : phoneDigits;
    if (!fullName || fullName.length > 120) details.push({ field: 'customer.fullName', message: 'Full name is required and must be 120 characters or fewer.' });
    if (!/^[6-9]\d{9}$/.test(localPhone)) details.push({ field: 'customer.phone', message: 'Enter a valid Indian mobile number.' });

    const addressInput = body.address && typeof body.address === 'object' ? body.address : {};
    const line1 = cleanText(addressInput.line1);
    const city = cleanText(addressInput.city);
    const postalCode = cleanText(addressInput.postalCode);
    if (!line1 || line1.length > 250) details.push({ field: 'address.line1', message: 'Address is required and must be 250 characters or fewer.' });
    if (!city || city.length > 100) details.push({ field: 'address.city', message: 'City is required and must be 100 characters or fewer.' });
    if (!/^\d{6}$/.test(postalCode)) details.push({ field: 'address.postalCode', message: 'PIN code must contain exactly 6 digits.' });

    const deliverySlot = cleanText(body.deliverySlot);
    if (!DELIVERY_SLOTS.has(deliverySlot)) details.push({ field: 'deliverySlot', message: 'Choose one of the available delivery slots.' });
    const paymentMethod = cleanText(body.paymentMethod).toLowerCase();
    if (!PAYMENT_METHODS.has(paymentMethod)) {
      if (paymentMethod === 'upi' || paymentMethod === 'card') {
        throw new AppError(422, 'PAYMENT_METHOD_UNAVAILABLE', 'Select Razorpay for online payments or choose Cash on Delivery.');
      }
      details.push({ field: 'paymentMethod', message: 'Choose Cash on Delivery or Razorpay.' });
    }

    let rawDiscountCode = null;
    if (body.discountCode != null && body.discountCode !== '') {
      if (typeof body.discountCode !== 'string') details.push({ field: 'discountCode', message: 'Coupon code must be text.' });
      else rawDiscountCode = cleanText(body.discountCode).toUpperCase() || null;
    }
    if (rawDiscountCode && !/^[A-Z0-9_-]{3,40}$/.test(rawDiscountCode)) details.push({ field: 'discountCode', message: 'Coupon code format is invalid.' });
    if (details.length) fail(details);

    items.sort((first, second) => first.productId.localeCompare(second.productId));
    request.idempotencyKey = key;
    request.validatedOrder = {
      items,
      customer: { fullName, phone: normalizePhone(phoneInput) },
      address: { line1, city, postalCode },
      deliverySlot,
      paymentMethod,
      discountCode: rawDiscountCode,
    };
    next();
  } catch (error) {
    next(error);
  }
}

export function requireCsrfForRazorpayOrder(request, response, next) {
  if (typeof request.body?.paymentMethod === 'string' && request.body.paymentMethod.trim().toLowerCase() === 'razorpay') {
    return requireCsrf(request, response, next);
  }
  next();
}

export function validatePaymentVerification(request, response, next) {
  const body = request.body && typeof request.body === 'object' && !Array.isArray(request.body) ? request.body : {};
  const { providerOrderId, paymentId, signature } = body;
  if (typeof providerOrderId !== 'string' || !/^order_[A-Za-z0-9]+$/.test(providerOrderId)
    || typeof paymentId !== 'string' || !/^pay_[A-Za-z0-9]+$/.test(paymentId)
    || typeof signature !== 'string' || !/^[a-f\d]{64}$/i.test(signature)) {
    return next(new AppError(422, 'VALIDATION_ERROR', 'Payment verification details are invalid.'));
  }
  request.validatedPayment = { providerOrderId, paymentId, signature };
  next();
}

export function validatePaymentFailure(request, response, next) {
  const body = request.body && typeof request.body === 'object' && !Array.isArray(request.body) ? request.body : {};
  const { providerOrderId, paymentId } = body;
  if (typeof providerOrderId !== 'string' || !/^order_[A-Za-z0-9]+$/.test(providerOrderId)
    || typeof paymentId !== 'string' || !/^pay_[A-Za-z0-9]+$/.test(paymentId)) {
    return next(new AppError(422, 'VALIDATION_ERROR', 'Payment failure details are invalid.'));
  }
  request.validatedPaymentFailure = { providerOrderId, paymentId };
  next();
}
