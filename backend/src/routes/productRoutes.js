import { Router } from 'express';
import { createProductController } from '../controllers/productController.js';
import { validateProductId, validateProductQuery } from '../middleware/validateRequest.js';
import { createProductService } from '../services/productService.js';

export function createProductRouter(database) {
  const router = Router();
  const controller = createProductController(createProductService(database));
  router.get('/', validateProductQuery, controller.getProducts);
  router.get('/:id', validateProductId, controller.getProduct);
  return router;
}
