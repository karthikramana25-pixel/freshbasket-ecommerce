import { Router } from 'express';
import { createProductController } from '../controllers/productController.js';
import { createProductService } from '../services/productService.js';

export function createCategoryRouter(database) {
  const router = Router();
  const controller = createProductController(createProductService(database));
  router.get('/', controller.getCategories);
  return router;
}
