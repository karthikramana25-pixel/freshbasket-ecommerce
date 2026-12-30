import cors from 'cors';
import express from 'express';
import { env } from './config/env.js';
import { pool } from './config/db.js';
import { AppError } from './middleware/appError.js';
import { errorHandler, notFound } from './middleware/errorHandler.js';
import { createCategoryRouter } from './routes/categoryRoutes.js';
import { createHealthRouter } from './routes/healthRoutes.js';
import { createOrderRouter } from './routes/orderRoutes.js';
import { createProductRouter } from './routes/productRoutes.js';
import { createAuthRouter } from './auth/auth.routes.js';
import { createSessionMiddleware, createSessionStore } from './config/session.js';
import { createPaymentRoutes } from './payments/paymentRoutes.js';
import { createRazorpayGateway } from './payments/razorpayGateway.js';

export function createApp({
  databasePool = pool,
  corsOrigins = env.corsOrigins,
  sessionSecret = env.sessionSecret,
  sessionStore = createSessionStore(databasePool),
  loginLimit = 5,
  loginWindowMs,
  paymentGateway,
} = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  const corsOptions = {
    methods: ['GET', 'POST', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Idempotency-Key', 'X-CSRF-Token'],
    exposedHeaders: ['Idempotent-Replay'],
    credentials: true,
    maxAge: 600,
  };
  app.use((request, response, next) => {
    const origin = request.get('Origin');
    if (!origin) return next();

    const requestOrigin = `${request.protocol}://${request.get('host')}`;
    if (origin !== requestOrigin && !corsOrigins.includes(origin)) {
      return next(new AppError(403, 'CORS_ORIGIN_DENIED', 'This origin is not allowed.'));
    }
    return cors({ ...corsOptions, origin })(request, response, next);
  });
  const gateway = paymentGateway || createRazorpayGateway({
    keyId: env.razorpayKeyId,
    keySecret: env.razorpayKeySecret,
    webhookSecret: env.razorpayWebhookSecret,
  });
  const payments = createPaymentRoutes(databasePool, gateway);
  app.post('/api/payments/razorpay/webhook', express.raw({ type: 'application/json', limit: '256kb' }), payments.webhook);
  app.use(express.json({ limit: '100kb' }));
  app.use(createSessionMiddleware({ store: sessionStore, secret: sessionSecret }));

  app.use('/api/auth', createAuthRouter(databasePool, { loginLimit, loginWindowMs }));
  app.use('/api/health', createHealthRouter(databasePool));
  app.use('/api/categories', createCategoryRouter(databasePool));
  app.use('/api/products', createProductRouter(databasePool));
  app.use('/api/payments', payments.router);
  app.use('/api/orders', createOrderRouter(databasePool, { paymentGateway: gateway }));

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
