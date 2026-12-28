import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { createAuthController } from './auth.controller.js';
import { createAuthService } from './auth.service.js';
import { requireAuthentication, requireCsrf } from './auth.middleware.js';
import { validateLogin, validateRegistration } from './auth.validation.js';

export function createAuthRouter(pool, { loginLimit = 5, loginWindowMs = 15 * 60 * 1000 } = {}) {
  const router = Router();
  const service = createAuthService(pool);
  const controller = createAuthController(service);
  const loginLimiter = rateLimit({
    windowMs: loginWindowMs,
    limit: loginLimit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: { code: 'LOGIN_RATE_LIMITED', message: 'Too many login attempts. Try again in 15 minutes.' } },
  });
  const registrationLimiter = rateLimit({
    windowMs: loginWindowMs,
    limit: 10,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: { code: 'REGISTRATION_RATE_LIMITED', message: 'Too many registration attempts. Try again later.' } },
  });

  router.get('/csrf', controller.csrf);
  router.post('/register', registrationLimiter, requireCsrf, validateRegistration, controller.register);
  router.post('/login', loginLimiter, requireCsrf, validateLogin, controller.login);
  router.post('/logout', requireCsrf, controller.logout);
  router.get('/me', requireAuthentication, controller.me);
  return router;
}
