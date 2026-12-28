import { asyncHandler } from '../middleware/asyncHandler.js';
import { AppError } from '../middleware/appError.js';
import { createCsrfToken } from './auth.middleware.js';
import { env } from '../config/env.js';
import { sessionCookieName } from '../config/session.js';

function regenerateSession(request) {
  return new Promise((resolve, reject) => {
    request.session.regenerate((error) => error ? reject(error) : resolve());
  });
}

function destroySession(request) {
  return new Promise((resolve, reject) => {
    request.session.destroy((error) => error ? reject(error) : resolve());
  });
}

export function createAuthController(service) {
  return {
    csrf: asyncHandler(async (request, response) => {
      if (!request.session.csrfToken) request.session.csrfToken = createCsrfToken();
      response.set('Cache-Control', 'no-store');
      response.json({ data: { csrfToken: request.session.csrfToken } });
    }),

    register: asyncHandler(async (request, response) => {
      const user = await service.register(request.validatedAuth);
      await regenerateSession(request);
      request.session.userId = user.id;
      request.session.csrfToken = createCsrfToken();
      response.set('Cache-Control', 'no-store');
      response.status(201).json({ data: { user, csrfToken: request.session.csrfToken } });
    }),

    login: asyncHandler(async (request, response) => {
      const user = await service.login(request.validatedAuth);
      if (!user) throw new AppError(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect.');

      await regenerateSession(request);
      request.session.userId = user.id;
      request.session.csrfToken = createCsrfToken();
      response.set('Cache-Control', 'no-store');
      response.json({ data: { user, csrfToken: request.session.csrfToken } });
    }),

    me: asyncHandler(async (request, response) => {
      const result = await service.getUser(request.session.userId);
      if (!result) throw new AppError(401, 'AUTHENTICATION_REQUIRED', 'Please log in to continue.');
      response.set('Cache-Control', 'no-store');
      response.json({ data: { user: result } });
    }),

    logout: asyncHandler(async (request, response) => {
      await destroySession(request);
      response.set('Cache-Control', 'no-store');
      response.clearCookie(sessionCookieName, {
        httpOnly: true,
        secure: env.cookieSecure || request.secure,
        sameSite: 'lax',
        path: '/',
      });
      response.json({ data: { loggedOut: true } });
    }),
  };
}
