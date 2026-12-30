import { Router } from 'express';
import { env } from '../config/env.js';
import { requireCsrf } from '../auth/auth.middleware.js';
import { validateOrderId, validatePaymentFailure, validatePaymentVerification } from '../middleware/validateRequest.js';
import { createPaymentController } from './paymentController.js';
import { createPaymentService } from './paymentService.js';
import { createRazorpayGateway } from './razorpayGateway.js';

export function createPaymentRoutes(databasePool, gateway = createRazorpayGateway({
  keyId: env.razorpayKeyId,
  keySecret: env.razorpayKeySecret,
  webhookSecret: env.razorpayWebhookSecret,
})) {
  const router = Router();
  const service = createPaymentService(databasePool, gateway);
  const controller = createPaymentController(service);

  router.get('/orders/:id/status', validateOrderId, controller.status);
  router.post('/orders/:id/razorpay-order', requireCsrf, validateOrderId, controller.startRazorpay);
  router.post('/orders/:id/verify', requireCsrf, validateOrderId, validatePaymentVerification, controller.verify);
  router.post('/orders/:id/failed', requireCsrf, validateOrderId, validatePaymentFailure, controller.failed);

  return {
    router,
    webhook: controller.webhook,
    service,
  };
}
