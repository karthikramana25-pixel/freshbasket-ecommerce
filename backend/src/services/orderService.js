import { createHash } from 'node:crypto';
import { AppError } from '../middleware/appError.js';
import { insertAddress } from '../models/addressModel.js';
import {
  attachOrderToIdempotencyKey,
  claimIdempotencyKey,
  findActiveCouponForUpdate,
  findOrderById,
  insertOrder,
  insertOrderItem,
  lockProductsInOrder,
  reduceStock,
} from '../models/orderModel.js';
import { calculateLineTotal, calculateOrderTotals } from './pricingService.js';
import { paymentReservationExpiry } from '../payments/paymentService.js';

function hashRequest(order, identity) {
  const ownerKey = order.paymentMethod === 'razorpay' ? (identity.userId || identity.sessionId || null) : null;
  return createHash('sha256').update(JSON.stringify({ order, ownerKey })).digest('hex');
}

export function createOrderService(pool) {
  return {
    async createOrder(order, idempotencyKey, identity = {}) {
      if (order.paymentMethod === 'razorpay' && !identity.userId && !identity.sessionId) {
        throw new AppError(403, 'CHECKOUT_SESSION_REQUIRED', 'Refresh checkout and try again.');
      }
      const requestHash = hashRequest(order, identity);
      const client = await pool.connect();
      let inTransaction = false;
      try {
        await client.query('BEGIN');
        inTransaction = true;

        const existingKey = await claimIdempotencyKey(client, idempotencyKey, requestHash);
        if (existingKey.request_hash.trim() !== requestHash) {
          throw new AppError(409, 'IDEMPOTENCY_KEY_REUSED', 'This Idempotency-Key was already used for a different order request.');
        }
        if (existingKey.order_id) {
          const existingOrder = await findOrderById(client, existingKey.order_id);
          if (!existingOrder) throw new Error('Idempotency record points to a missing order.');
          await client.query('COMMIT');
          inTransaction = false;
          return { order: existingOrder, replayed: true };
        }

        let discountPercent = 0;
        if (order.discountCode) {
          const coupon = await findActiveCouponForUpdate(client, order.discountCode);
          if (!coupon) throw new AppError(422, 'INVALID_COUPON', 'Coupon is invalid, inactive, or expired.');
          discountPercent = coupon.discount_percent;
        }

        const productIds = order.items.map((item) => item.productId).sort((first, second) => first.localeCompare(second));
        const lockedRows = await lockProductsInOrder(client, productIds);
        const productsById = new Map(lockedRows.map((product) => [product.id, product]));
        const missingIds = productIds.filter((id) => !productsById.has(id));
        if (missingIds.length) {
          throw new AppError(404, 'PRODUCT_NOT_FOUND', 'One or more products were not found.', { productIds: missingIds });
        }

        const items = order.items.map((requested) => {
          const product = productsById.get(requested.productId);
          if (!product.is_active || product.stock_quantity < requested.quantity) {
            throw new AppError(409, 'PRODUCT_UNAVAILABLE', 'A product is inactive or does not have enough stock.', {
              productId: product.id,
              availableQuantity: product.stock_quantity,
            });
          }
          return {
            productId: product.id,
            productName: product.name,
            quantity: requested.quantity,
            unitPrice: product.price,
          };
        });
        const totals = calculateOrderTotals(items, discountPercent);

        const address = await insertAddress(client, {
          ...order.address,
          fullName: order.customer.fullName,
          phone: order.customer.phone,
        });
        const savedOrder = await insertOrder(client, {
          addressId: address.id,
          paymentMethod: order.paymentMethod,
          userId: identity.userId,
          guestSessionId: identity.userId ? null : (order.paymentMethod === 'razorpay' ? identity.sessionId : null),
          paymentExpiresAt: order.paymentMethod === 'razorpay' ? paymentReservationExpiry() : null,
          discountCode: order.discountCode,
          ...totals,
          deliverySlot: order.deliverySlot,
        });

        for (const item of items) {
          await insertOrderItem(client, {
            orderId: savedOrder.id,
            ...item,
            lineTotal: calculateLineTotal(item.unitPrice, item.quantity),
          });
          const decremented = await reduceStock(client, item.productId, item.quantity);
          if (!decremented) {
            throw new AppError(409, 'PRODUCT_UNAVAILABLE', 'Product stock changed while this order was being placed.', { productId: item.productId });
          }
        }

        await attachOrderToIdempotencyKey(client, idempotencyKey, savedOrder.id);
        const responseOrder = await findOrderById(client, savedOrder.id);
        await client.query('COMMIT');
        inTransaction = false;
        return { order: responseOrder, replayed: false };
      } catch (error) {
        if (inTransaction) {
          try { await client.query('ROLLBACK'); } catch (rollbackError) {
            console.error('Order transaction rollback failed:', rollbackError.message);
          }
        }
        throw error;
      } finally {
        client.release();
      }
    },

    async getOrder(id) {
      const order = await findOrderById(pool, id);
      if (!order) throw new AppError(404, 'ORDER_NOT_FOUND', 'Order was not found.');
      return order;
    },
  };
}
