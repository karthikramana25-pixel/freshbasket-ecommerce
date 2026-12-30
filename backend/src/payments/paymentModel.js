export async function lockOwnedOrder(database, orderId, identity) {
  const result = await database.query(`
    SELECT id, user_id, guest_session_id, order_status, payment_method, payment_status,
           total, currency, payment_expires_at
    FROM orders
    WHERE id = $1
      AND ((user_id IS NOT NULL AND user_id = $2)
        OR (user_id IS NULL AND guest_session_id IS NOT NULL AND guest_session_id = $3))
    FOR UPDATE
  `, [orderId, identity.userId || null, identity.sessionId || null]);
  return result.rows[0] || null;
}

export async function findAttemptForProviderOrder(database, providerOrderId, { forUpdate = false } = {}) {
  const result = await database.query(`
    SELECT pa.*, o.user_id, o.guest_session_id, o.order_status, o.payment_status,
           o.payment_expires_at
    FROM payment_attempts pa
    JOIN orders o ON o.id = pa.order_id
    WHERE pa.provider_order_id = $1
    ${forUpdate ? 'FOR UPDATE OF pa, o' : ''}
  `, [providerOrderId]);
  return result.rows[0] || null;
}

export async function findActiveAttempt(database, orderId) {
  const result = await database.query(`
    SELECT id, provider_order_id, amount_paise, currency, status, created_at
    FROM payment_attempts
    WHERE order_id = $1 AND status IN ('creating', 'created')
    ORDER BY created_at DESC
    LIMIT 1
  `, [orderId]);
  return result.rows[0] || null;
}

export async function createAttempt(database, { orderId, amountPaise, idempotencyKey }) {
  const result = await database.query(`
    INSERT INTO payment_attempts (order_id, provider, amount_paise, status, idempotency_key)
    VALUES ($1, 'razorpay', $2, 'creating', $3)
    RETURNING id, order_id, amount_paise, currency, status
  `, [orderId, amountPaise, idempotencyKey]);
  return result.rows[0];
}

export async function updateAttemptProviderOrder(database, attemptId, providerOrderId) {
  const result = await database.query(`
    UPDATE payment_attempts SET provider_order_id = $2, status = 'created', updated_at = now()
    WHERE id = $1 AND status = 'creating'
    RETURNING id, order_id, amount_paise, currency, status, provider_order_id
  `, [attemptId, providerOrderId]);
  return result.rows[0];
}

export async function failCreatingAttempt(database, attemptId, code, description) {
  await database.query(`
    UPDATE payment_attempts SET status = 'failed', failure_code = $2,
      failure_description = $3, failed_at = COALESCE(failed_at, now()), updated_at = now()
    WHERE id = $1 AND status = 'creating'
  `, [attemptId, code, description]);
}

export async function claimWebhookEvent(database, eventId, eventType) {
  const result = await database.query(`
    INSERT INTO payment_webhook_events (event_id, event_type)
    VALUES ($1, $2) ON CONFLICT (event_id) DO NOTHING RETURNING event_id
  `, [eventId, eventType]);
  return result.rowCount === 1;
}

export async function markAttemptFailed(database, attemptId, failureCode, failureDescription) {
  await database.query(`
    UPDATE payment_attempts SET status = 'failed', failure_code = $2,
      failure_description = $3, updated_at = now()
    WHERE id = $1 AND status IN ('creating', 'created')
  `, [attemptId, failureCode || null, failureDescription || null]);
  await database.query(`
    UPDATE orders SET payment_status = 'failed', updated_at = now()
    WHERE id = (SELECT order_id FROM payment_attempts WHERE id = $1)
      AND payment_status IN ('pending', 'failed') AND order_status = 'payment_pending'
  `, [attemptId]);
}

export async function recordCapturedPayment(database, attempt, paymentId) {
  const order = await lockOwnedOrderForProvider(database, attempt.order_id);
  if (!order) throw new Error('Payment attempt is linked to a missing order.');
  if (['paid', 'refund_pending', 'refunded'].includes(order.payment_status)) {
    const currentPayment = await database.query(`
      SELECT id FROM payment_attempts WHERE order_id = $1 AND provider_payment_id = $2
    `, [attempt.order_id, paymentId]);
    if (currentPayment.rowCount) return { late: order.payment_status !== 'paid', duplicate: true, status: order.payment_status };
    await database.query(`
      UPDATE payment_attempts SET provider_payment_id = $2, status = 'refund_pending',
        captured_at = COALESCE(captured_at, now()), updated_at = now()
      WHERE id = $1 AND provider_payment_id IS NULL
    `, [attempt.id, paymentId]);
    return { late: true, duplicate: false, status: 'refund_pending' };
  }
  const late = order.order_status !== 'payment_pending'
    || !order.payment_expires_at
    || new Date(order.payment_expires_at).getTime() <= Date.now();
  if (late) {
    await database.query(`
      UPDATE payment_attempts SET provider_payment_id = $2, status = 'refund_pending',
        captured_at = COALESCE(captured_at, now()), updated_at = now()
      WHERE id = $1 AND provider_payment_id IS NULL
    `, [attempt.id, paymentId]);
    await database.query(`
      UPDATE orders SET payment_status = 'refund_pending', order_status = 'cancelled', updated_at = now()
      WHERE id = $1 AND payment_status <> 'paid'
    `, [attempt.order_id]);
    return { late: true, duplicate: false, status: 'refund_pending' };
  }
  const update = await database.query(`
    UPDATE payment_attempts SET provider_payment_id = $2, status = 'captured',
      captured_at = COALESCE(captured_at, now()), updated_at = now()
    WHERE id = $1 AND status <> 'captured' AND (provider_payment_id IS NULL OR provider_payment_id = $2)
  `, [attempt.id, paymentId]);
  if (update.rowCount) {
    await database.query(`
      UPDATE orders SET payment_status = 'paid', order_status = 'placed', updated_at = now()
      WHERE id = $1 AND payment_status <> 'paid' AND order_status = 'payment_pending'
    `, [attempt.order_id]);
  }
  return { late: false, duplicate: !update.rowCount, status: 'paid' };
}

async function lockOwnedOrderForProvider(database, id) {
  const result = await database.query(`
    SELECT id, order_status, payment_status, payment_expires_at
    FROM orders WHERE id = $1 FOR UPDATE
  `, [id]);
  return result.rows[0] || null;
}

export async function expireOneReservation(database) {
  const orderResult = await database.query(`
    SELECT id FROM orders
    WHERE payment_method = 'razorpay' AND order_status = 'payment_pending'
      AND payment_expires_at <= now()
    ORDER BY payment_expires_at, id
    LIMIT 1 FOR UPDATE SKIP LOCKED
  `);
  const order = orderResult.rows[0];
  if (!order) return false;
  const items = await database.query(`
    SELECT product_id, quantity FROM order_items WHERE order_id = $1 ORDER BY product_id
  `, [order.id]);
  for (const item of items.rows) {
    await database.query(`
      UPDATE products SET stock_quantity = stock_quantity + $2, updated_at = now() WHERE id = $1
    `, [item.product_id, item.quantity]);
  }
  await database.query(`
    UPDATE payment_attempts SET status = 'expired', updated_at = now()
    WHERE order_id = $1 AND status IN ('creating', 'created', 'failed')
  `, [order.id]);
  await database.query(`
    UPDATE orders SET order_status = 'cancelled', payment_status = 'failed', updated_at = now()
    WHERE id = $1 AND order_status = 'payment_pending'
  `, [order.id]);
  return true;
}

export async function findRefundPendingAttempts(database) {
  const result = await database.query(`
    SELECT id, provider_payment_id, provider_refund_id, amount_paise FROM payment_attempts
    WHERE status = 'refund_pending' AND provider_payment_id IS NOT NULL
    ORDER BY updated_at LIMIT 20
  `);
  return result.rows;
}

export async function saveRefundId(database, attemptId, refundId) {
  await database.query(`
    UPDATE payment_attempts SET provider_refund_id = COALESCE(provider_refund_id, $2), updated_at = now()
    WHERE id = $1 AND status = 'refund_pending'
  `, [attemptId, refundId]);
}

export async function markRefundByProviderId(database, refundId) {
  const result = await database.query(`
    UPDATE payment_attempts SET status = 'refunded', refunded_at = COALESCE(refunded_at, now()), updated_at = now()
    WHERE provider_refund_id = $1 AND status = 'refund_pending' RETURNING order_id
  `, [refundId]);
  if (result.rows[0]) {
    await database.query(`
      UPDATE orders SET payment_status = 'refunded', updated_at = now()
      WHERE id = $1 AND payment_status = 'refund_pending'
    `, [result.rows[0].order_id]);
  }
}

export async function markRefunded(database, attemptId) {
  await database.query(`
    UPDATE payment_attempts SET status = 'refunded', refunded_at = COALESCE(refunded_at, now()), updated_at = now()
    WHERE id = $1 AND status = 'refund_pending'
  `, [attemptId]);
  await database.query(`
    UPDATE orders SET payment_status = 'refunded', updated_at = now()
    WHERE id = (SELECT order_id FROM payment_attempts WHERE id = $1) AND payment_status = 'refund_pending'
  `, [attemptId]);
}
