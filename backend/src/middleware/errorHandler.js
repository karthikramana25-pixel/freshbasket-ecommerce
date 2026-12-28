import { AppError } from './appError.js';

export function notFound(request, response, next) {
  next(new AppError(404, 'ROUTE_NOT_FOUND', `No route matches ${request.method} ${request.path}.`));
}

export function errorHandler(error, request, response, next) {
  if (response.headersSent) return next(error);
  if (error.type === 'entity.parse.failed') {
    return response.status(400).json({ error: { code: 'INVALID_JSON', message: 'Request body must contain valid JSON.' } });
  }
  const knownError = error instanceof AppError;
  const status = knownError ? error.status : 500;
  const payload = {
    error: {
      code: knownError ? error.code : 'INTERNAL_ERROR',
      message: knownError ? error.message : 'An unexpected server error occurred.',
      ...(knownError && error.details ? { details: error.details } : {}),
    },
  };
  if (status >= 500) console.error('Request failed:', error.message);
  return response.status(status).json(payload);
}
