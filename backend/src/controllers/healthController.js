import { asyncHandler } from '../middleware/asyncHandler.js';

export function createHealthController(database) {
  return {
    getHealth: asyncHandler(async (request, response) => {
      try {
        await database.query('SELECT 1');
        response.json({ data: { status: 'ok', database: 'connected', timestamp: new Date().toISOString() } });
      } catch {
        response.status(503).json({ data: { status: 'degraded', database: 'unavailable', timestamp: new Date().toISOString() } });
      }
    }),
  };
}
