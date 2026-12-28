import { Router } from 'express';
import { createOrderController } from '../controllers/orderController.js';
import { validateCreateOrder, validateOrderId } from '../middleware/validateRequest.js';
import { createOrderService } from '../services/orderService.js';

export function createOrderRouter(databasePool) {
  const router = Router();
  const controller = createOrderController(createOrderService(databasePool));
  router.post('/', validateCreateOrder, controller.createOrder);
  router.get('/:id', validateOrderId, controller.getOrder);
  return router;
}
