import { Router } from 'express';
import { createOrderController } from '../controllers/orderController.js';
import { requireCsrfForRazorpayOrder, validateCreateOrder, validateOrderId } from '../middleware/validateRequest.js';
import { createOrderService } from '../services/orderService.js';
import { AppError } from '../middleware/appError.js';

export function createOrderRouter(databasePool, { paymentGateway } = {}) {
  const router = Router();
  const controller = createOrderController(createOrderService(databasePool));
  router.post('/', (request, response, next) => {
    if (typeof request.body?.paymentMethod === 'string'
      && request.body.paymentMethod.trim().toLowerCase() === 'razorpay'
      && !paymentGateway?.configured) {
      return next(new AppError(503, 'PAYMENTS_UNAVAILABLE', 'Online payments are not configured. Choose Cash on Delivery or try again later.'));
    }
    next();
  }, requireCsrfForRazorpayOrder, validateCreateOrder, controller.createOrder);
  router.get('/:id', validateOrderId, controller.getOrder);
  return router;
}
