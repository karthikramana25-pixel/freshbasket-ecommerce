import { randomBytes, timingSafeEqual } from 'node:crypto';
import { AppError } from '../middleware/appError.js';

export function createCsrfToken() {
  return randomBytes(32).toString('base64url');
}

export function requireCsrf(request, response, next) {
  const expected = request.session?.csrfToken;
  const provided = request.get('X-CSRF-Token');
  if (typeof expected !== 'string' || typeof provided !== 'string') {
    return next(new AppError(403, 'CSRF_TOKEN_REQUIRED', 'Refresh the page and try again.'));
  }

  const expectedBuffer = Buffer.from(expected);
  const providedBuffer = Buffer.from(provided);
  if (expectedBuffer.length !== providedBuffer.length || !timingSafeEqual(expectedBuffer, providedBuffer)) {
    return next(new AppError(403, 'CSRF_TOKEN_INVALID', 'Refresh the page and try again.'));
  }
  return next();
}

export function requireAuthentication(request, response, next) {
  const expiresAt = request.session?.cookie?.expires;
  if (!request.session?.userId || (expiresAt && new Date(expiresAt).getTime() <= Date.now())) {
    return next(new AppError(401, 'AUTHENTICATION_REQUIRED', 'Please log in to continue.'));
  }
  return next();
}
