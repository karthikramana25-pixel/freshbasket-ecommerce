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

export function createApp({
  databasePool = pool,
  corsOrigins = env.corsOrigins,
  sessionSecret = env.sessionSecret,
  sessionStore = createSessionStore(databasePool),
  loginLimit = 5,
  loginWindowMs,
} = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(cors({
    origin(origin, callback) {
      if (!origin || corsOrigins.includes(origin)) return callback(null, true);
      return callback(new AppError(403, 'CORS_ORIGIN_DENIED', 'This origin is not allowed.'));
    },
    methods: ['GET', 'POST', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Idempotency-Key', 'X-CSRF-Token'],
    exposedHeaders: ['Idempotent-Replay'],
    credentials: true,
    maxAge: 600,
  }));
  app.use(express.json({ limit: '100kb' }));
  app.use(createSessionMiddleware({ store: sessionStore, secret: sessionSecret }));

  app.use('/api/auth', createAuthRouter(databasePool, { loginLimit, loginWindowMs }));
  app.use('/api/health', createHealthRouter(databasePool));
  app.use('/api/categories', createCategoryRouter(databasePool));
  app.use('/api/products', createProductRouter(databasePool));
  app.use('/api/orders', createOrderRouter(databasePool));

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
