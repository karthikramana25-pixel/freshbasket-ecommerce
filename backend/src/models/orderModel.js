export async function claimIdempotencyKey(database, key, requestHash) {
  await database.query(`
    INSERT INTO idempotency_keys (key, request_hash)
    VALUES ($1, $2)
    ON CONFLICT (key) DO NOTHING
  `, [key, requestHash]);
  const result = await database.query(`
    SELECT key, request_hash, order_id
    FROM idempotency_keys
    WHERE key = $1
    FOR UPDATE
  `, [key]);
  return result.rows[0];
}

export async function lockProductsInOrder(database, productIds) {
  const result = await database.query(`
    SELECT id, name, price, stock_quantity, is_active
    FROM products
    WHERE id = ANY($1::text[])
    ORDER BY id ASC
    FOR UPDATE
  `, [productIds]);
  return result.rows;
}

export async function findActiveCouponForUpdate(database, code) {
  const result = await database.query(`
    SELECT code, discount_percent
    FROM coupons
    WHERE code = $1
      AND is_active = true
      AND (starts_at IS NULL OR starts_at <= now())
      AND (expires_at IS NULL OR expires_at > now())
    FOR SHARE
  `, [code]);
  return result.rows[0] || null;
}

export async function insertOrder(database, order) {
  const isOnline = order.paymentMethod === 'razorpay';
  const result = await database.query(`
    INSERT INTO orders
      (address_id, user_id, guest_session_id, order_status, payment_method, payment_status, discount_code,
       subtotal, delivery_fee, discount_amount, total, delivery_slot, payment_expires_at)
    VALUES ($1, $2, $3, $4, $5, 'pending', $6, $7, $8, $9, $10, $11, $12)
    RETURNING id, order_status, payment_method, payment_status, discount_code,
              subtotal, delivery_fee, discount_amount, total, currency,
              delivery_slot, payment_expires_at, created_at
  `, [order.addressId, order.userId || null, order.guestSessionId || null,
    isOnline ? 'payment_pending' : 'placed', order.paymentMethod, order.discountCode,
    order.subtotal, order.deliveryFee, order.discountAmount, order.total, order.deliverySlot,
    order.paymentExpiresAt || null]);
  return result.rows[0];
}

export async function insertOrderItem(database, item) {
  await database.query(`
    INSERT INTO order_items (order_id, product_id, product_name, quantity, unit_price, line_total)
    VALUES ($1, $2, $3, $4, $5, $6)
  `, [item.orderId, item.productId, item.productName, item.quantity, item.unitPrice, item.lineTotal]);
}

export async function reduceStock(database, productId, quantity) {
  const result = await database.query(`
    UPDATE products
    SET stock_quantity = stock_quantity - $2, updated_at = now()
    WHERE id = $1 AND stock_quantity >= $2
    RETURNING id
  `, [productId, quantity]);
  return result.rowCount === 1;
}

export async function attachOrderToIdempotencyKey(database, key, orderId) {
  await database.query('UPDATE idempotency_keys SET order_id = $2 WHERE key = $1', [key, orderId]);
}

export async function findOrderById(database, id) {
  const orderResult = await database.query(`
    SELECT o.id, o.order_status, o.payment_method, o.payment_status, o.discount_code,
           o.subtotal, o.delivery_fee, o.discount_amount, o.total, o.currency,
           o.delivery_slot, o.payment_expires_at, o.created_at,
           a.full_name, a.phone, a.line1, a.city, a.postal_code
    FROM orders AS o
    INNER JOIN addresses AS a ON a.id = o.address_id
    WHERE o.id = $1
  `, [id]);
  if (!orderResult.rows[0]) return null;

  const order = orderResult.rows[0];
  const itemsResult = await database.query(`
    SELECT product_id, product_name, quantity, unit_price, line_total
    FROM order_items
    WHERE order_id = $1
    ORDER BY product_name
  `, [id]);
  return mapOrder(order, itemsResult.rows);
}

export function mapOrder(order, rows) {
  return {
    id: order.id,
    status: order.order_status,
    paymentMethod: order.payment_method,
    paymentStatus: order.payment_status,
    paymentExpiresAt: order.payment_expires_at,
    discountCode: order.discount_code,
    currency: order.currency.trim(),
    deliverySlot: order.delivery_slot,
    createdAt: order.created_at,
    totals: {
      subtotal: Number(order.subtotal),
      delivery: Number(order.delivery_fee),
      discount: Number(order.discount_amount),
      total: Number(order.total),
    },
    address: {
      fullName: order.full_name,
      phone: order.phone,
      line1: order.line1,
      city: order.city,
      postalCode: order.postal_code,
    },
    items: rows.map((item) => ({
      productId: item.product_id,
      name: item.product_name,
      quantity: item.quantity,
      unitPrice: Number(item.unit_price),
      lineTotal: Number(item.line_total),
    })),
  };
}
