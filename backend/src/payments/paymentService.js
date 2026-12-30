import { randomUUID } from 'node:crypto';
import { AppError } from '../middleware/appError.js';
import {
  claimWebhookEvent,
  createAttempt,
  expireOneReservation,
  failCreatingAttempt,
  findActiveAttempt,
  findAttemptForProviderOrder,
  findRefundPendingAttempts,
  lockOwnedOrder,
  markAttemptFailed,
  markRefundByProviderId,
  markRefunded,
  recordCapturedPayment,
  saveRefundId,
  updateAttemptProviderOrder,
} from './paymentModel.js';

const RESERVATION_MS = 15 * 60 * 1000;

function amountToPaise(amount) {
  const paise = Math.round(Number(amount) * 100);
  if (!Number.isSafeInteger(paise) || paise <= 0) throw new AppError(422, 'INVALID_ORDER_AMOUNT', 'The order amount is invalid.');
  return paise;
}

function assertOwner(order, identity) {
  const owns = order && (order.user_id
    ? order.user_id === identity.userId
    : order.guest_session_id && order.guest_session_id === identity.sessionId);
  if (!owns) throw new AppError(404, 'ORDER_NOT_FOUND', 'Order was not found.');
}

async function inTransaction(pool, callback) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await callback(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch { /* Preserve the original error. */ }
    throw error;
  } finally {
    client.release();
  }
}

export function createPaymentService(pool, gateway) {
  async function refundLatePayment(attempt) {
    if (!attempt.provider_payment_id) return;
    try {
      let refund;
      if (attempt.provider_refund_id) {
        refund = await gateway.fetchRefund(attempt.provider_refund_id);
      } else {
        refund = await gateway.refundPayment(attempt.provider_payment_id, {
          amountPaise: Number(attempt.amount_paise),
          idempotencyKey: `freshbasket_refund_${attempt.id}`,
        });
        if (refund.id) await inTransaction(pool, (client) => saveRefundId(client, attempt.id, refund.id));
      }
      if (refund.status === 'processed') await inTransaction(pool, (client) => markRefunded(client, attempt.id));
    } catch (error) {
      // Leave the attempt refund_pending. The periodic sweep retries with the same refund idempotency key.
      console.error('Late Razorpay payment refund remains pending:', error.code || 'PROVIDER_ERROR');
    }
  }

  async function applyCapturedPayment(providerOrderId, providerPayment) {
    const result = await inTransaction(pool, async (client) => {
      const attempt = await findAttemptForProviderOrder(client, providerOrderId, { forUpdate: true });
      if (!attempt) throw new AppError(404, 'PAYMENT_ATTEMPT_NOT_FOUND', 'Payment attempt was not found.');
      if (providerPayment.order_id !== attempt.provider_order_id
        || Number(providerPayment.amount) !== Number(attempt.amount_paise)
        || providerPayment.currency !== attempt.currency.trim()) {
        throw new AppError(422, 'PAYMENT_DETAILS_MISMATCH', 'Payment details did not match this order.');
      }
      return { attempt, result: await recordCapturedPayment(client, attempt, providerPayment.id) };
    });
    if (result.result.late) await refundLatePayment({ ...result.attempt, provider_payment_id: providerPayment.id });
    if (!result.result.late) return { status: result.result.status };
    const current = await pool.query('SELECT payment_status FROM orders WHERE id = $1', [result.attempt.order_id]);
    return { status: current.rows[0]?.payment_status || result.result.status };
  }

  return {
    async getOrderPaymentStatus(orderId, identity) {
      const result = await pool.query(`
        SELECT id, order_status, payment_status, payment_method, total, currency
        FROM orders
        WHERE id = $1
          AND ((user_id IS NOT NULL AND user_id = $2)
            OR (user_id IS NULL AND guest_session_id IS NOT NULL AND guest_session_id = $3))
      `, [orderId, identity.userId || null, identity.sessionId || null]);
      const order = result.rows[0];
      if (!order) throw new AppError(404, 'ORDER_NOT_FOUND', 'Order was not found.');
      return {
        orderId: order.id,
        orderStatus: order.order_status,
        paymentStatus: order.payment_status,
        paymentMethod: order.payment_method,
        total: Number(order.total),
        currency: order.currency.trim(),
      };
    },

    async startRazorpayPayment(orderId, identity) {
      const setup = await inTransaction(pool, async (client) => {
        const order = await lockOwnedOrder(client, orderId, identity);
        if (!order) throw new AppError(404, 'ORDER_NOT_FOUND', 'Order was not found.');
        if (order.payment_method !== 'razorpay') throw new AppError(409, 'PAYMENT_METHOD_MISMATCH', 'This order is not an online payment order.');
        if (order.order_status !== 'payment_pending' || !order.payment_expires_at
          || new Date(order.payment_expires_at).getTime() <= Date.now()) {
          throw new AppError(409, 'PAYMENT_WINDOW_EXPIRED', 'This payment window has expired. Place a new order to continue.');
        }
        if (order.payment_status === 'paid' || order.payment_status === 'refund_pending' || order.payment_status === 'refunded') {
          throw new AppError(409, 'ORDER_ALREADY_PAID', 'This order cannot accept another payment.');
        }
        const active = await findActiveAttempt(client, orderId);
        if (active?.status === 'created') return { active, order };
        if (active?.status === 'creating') {
          const ageMs = Date.now() - new Date(active.created_at).getTime();
          if (ageMs < 30_000) throw new AppError(409, 'PAYMENT_CREATION_IN_PROGRESS', 'Payment setup is already in progress. Try again shortly.');
          await failCreatingAttempt(client, active.id, 'CREATION_TIMEOUT', 'Razorpay order creation did not complete.');
        }
        await client.query("UPDATE orders SET payment_status = 'pending', updated_at = now() WHERE id = $1", [orderId]);
        const amountPaise = amountToPaise(order.total);
        const attempt = await createAttempt(client, { orderId, amountPaise, idempotencyKey: randomUUID() });
        return { attempt, order };
      });

      if (setup.active) {
        return {
          keyId: gateway.keyId,
          providerOrderId: setup.active.provider_order_id,
          amount: Number(setup.active.amount_paise),
          currency: setup.active.currency.trim(),
          internalOrderId: orderId,
        };
      }

      try {
        const providerOrder = await gateway.createOrder({
          amountPaise: Number(setup.attempt.amount_paise),
          receipt: setup.attempt.id,
          internalOrderId: orderId,
        });
        if (!providerOrder.id || Number(providerOrder.amount) !== Number(setup.attempt.amount_paise)
          || providerOrder.currency !== 'INR') {
          throw new AppError(502, 'PAYMENT_PROVIDER_ERROR', 'Payment provider returned an invalid order.');
        }
        const saved = await updateAttemptProviderOrder(pool, setup.attempt.id, providerOrder.id);
        return {
          keyId: gateway.keyId,
          providerOrderId: saved.provider_order_id,
          amount: Number(saved.amount_paise),
          currency: saved.currency.trim(),
          internalOrderId: orderId,
        };
      } catch (error) {
        await failCreatingAttempt(pool, setup.attempt.id, error.code || 'PROVIDER_ERROR', 'Razorpay order creation failed.');
        throw error;
      }
    },

    async verifyCheckout({ internalOrderId, providerOrderId, paymentId, signature }, identity) {
      const attempt = await findAttemptForProviderOrder(pool, providerOrderId);
      assertOwner(attempt, identity);
      if (attempt.order_id !== internalOrderId) throw new AppError(422, 'PAYMENT_DETAILS_MISMATCH', 'Payment details did not match this order.');
      if (!gateway.verifyCheckoutSignature({ orderId: attempt.provider_order_id, paymentId, signature })) {
        throw new AppError(400, 'PAYMENT_SIGNATURE_INVALID', 'Payment could not be verified. Please contact support before retrying.');
      }
      const payment = await gateway.fetchPayment(paymentId);
      if (payment.order_id !== attempt.provider_order_id || Number(payment.amount) !== Number(attempt.amount_paise)
        || payment.currency !== attempt.currency.trim()) {
        throw new AppError(422, 'PAYMENT_DETAILS_MISMATCH', 'Payment details did not match this order.');
      }
      if (payment.status === 'captured') return applyCapturedPayment(providerOrderId, payment);
      if (payment.status === 'failed') {
        await inTransaction(pool, (client) => markAttemptFailed(client, attempt.id, payment.error_code, payment.error_description));
        return { status: 'failed' };
      }
      return { status: 'pending' };
    },

    async confirmFailedPayment({ internalOrderId, providerOrderId, paymentId }, identity) {
      const attempt = await findAttemptForProviderOrder(pool, providerOrderId);
      assertOwner(attempt, identity);
      if (attempt.order_id !== internalOrderId) throw new AppError(422, 'PAYMENT_DETAILS_MISMATCH', 'Payment details did not match this order.');
      const payment = await gateway.fetchPayment(paymentId);
      if (payment.order_id !== attempt.provider_order_id || Number(payment.amount) !== Number(attempt.amount_paise)
        || payment.currency !== attempt.currency.trim()) {
        throw new AppError(422, 'PAYMENT_DETAILS_MISMATCH', 'Payment details did not match this order.');
      }
      if (payment.status !== 'failed') return { status: payment.status === 'captured' ? 'paid' : 'pending' };
      await inTransaction(pool, (client) => markAttemptFailed(client, attempt.id, payment.error_code, payment.error_description));
      return { status: 'failed' };
    },

    async processWebhook(rawBody, signature, eventId) {
      if (!gateway.verifyWebhookSignature(rawBody, signature)) {
        throw new AppError(400, 'WEBHOOK_SIGNATURE_INVALID', 'Webhook signature is invalid.');
      }
      if (!eventId || eventId.length > 200) throw new AppError(400, 'WEBHOOK_EVENT_ID_REQUIRED', 'Webhook event id is missing or invalid.');
      let event;
      try { event = JSON.parse(rawBody.toString('utf8')); } catch {
        throw new AppError(400, 'WEBHOOK_BODY_INVALID', 'Webhook body is invalid.');
      }
      const eventType = event.event;
      if (!['payment.captured', 'payment.failed', 'order.paid', 'refund.processed'].includes(eventType)) {
        return { received: true, ignored: true };
      }
      let providerOrderId;
      let payment;
      const paymentEntity = event.payload?.payment?.entity;
      const orderEntity = event.payload?.order?.entity;
      if (eventType === 'refund.processed') {
        const refundId = event.payload?.refund?.entity?.id;
        if (!refundId) throw new AppError(400, 'WEBHOOK_BODY_INVALID', 'Webhook refund details are missing.');
        await inTransaction(pool, async (client) => {
          const claimed = await claimWebhookEvent(client, eventId, eventType);
          if (claimed) await markRefundByProviderId(client, refundId);
        });
        return { received: true };
      }
      payment = paymentEntity;
      providerOrderId = payment?.order_id || orderEntity?.id;
      if (!providerOrderId || !payment?.id) throw new AppError(400, 'WEBHOOK_BODY_INVALID', 'Webhook payment details are missing.');

      if (eventType === 'payment.failed') {
        await inTransaction(pool, async (client) => {
          const claimed = await claimWebhookEvent(client, eventId, eventType);
          if (!claimed) return;
          const attempt = await findAttemptForProviderOrder(client, providerOrderId, { forUpdate: true });
          if (attempt && attempt.status !== 'captured') {
            await markAttemptFailed(client, attempt.id, payment.error_code, payment.error_description);
          }
        });
        return { received: true };
      }

      if (payment.status !== 'captured' && payment.captured !== true) {
        throw new AppError(422, 'PAYMENT_NOT_CAPTURED', 'Payment has not been captured yet.');
      }

      await inTransaction(pool, async (client) => {
        const claimed = await claimWebhookEvent(client, eventId, eventType);
        if (!claimed) return;
        const attempt = await findAttemptForProviderOrder(client, providerOrderId, { forUpdate: true });
        if (!attempt) throw new AppError(404, 'PAYMENT_ATTEMPT_NOT_FOUND', 'Payment attempt was not found.');
        if (Number(payment.amount) !== Number(attempt.amount_paise) || payment.currency !== attempt.currency.trim()) {
          throw new AppError(422, 'PAYMENT_DETAILS_MISMATCH', 'Payment details did not match this order.');
        }
        const result = await recordCapturedPayment(client, attempt, payment.id);
        if (result.late) {
          // The refund worker will handle this after commit.
          await client.query(`UPDATE payment_attempts SET status = 'refund_pending' WHERE id = $1`, [attempt.id]);
        }
      });
      const lateAttempt = await pool.query(`
        SELECT id, provider_payment_id, provider_refund_id, amount_paise FROM payment_attempts
        WHERE provider_order_id = $1 AND status = 'refund_pending'
      `, [providerOrderId]);
      if (lateAttempt.rows[0]) await refundLatePayment(lateAttempt.rows[0]);
      return { received: true };
    },

    async expireReservations() {
      let expired = 0;
      while (await inTransaction(pool, expireOneReservation)) expired += 1;
      const refunds = await findRefundPendingAttempts(pool);
      for (const attempt of refunds) await refundLatePayment(attempt);
      return { expired, refundsChecked: refunds.length };
    },
  };
}

export function paymentReservationExpiry(now = Date.now()) {
  return new Date(now + RESERVATION_MS);
}
