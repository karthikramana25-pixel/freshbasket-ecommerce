import { Router } from 'express';
import { createHealthController } from '../controllers/healthController.js';

export function createHealthRouter(database) {
  const router = Router();
  const controller = createHealthController(database);
  router.get('/', controller.getHealth);
  return router;
}
