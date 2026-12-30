import { asyncHandler } from '../middleware/asyncHandler.js';

export function createOrderController(service) {
  return {
    createOrder: asyncHandler(async (request, response) => {
      const result = await service.createOrder(request.validatedOrder, request.idempotencyKey, {
        userId: request.session?.userId || null,
        sessionId: request.sessionID || null,
      });
      if (result.replayed) response.set('Idempotent-Replay', 'true');
      response.status(result.replayed ? 200 : 201).json({ data: result.order });
    }),
    getOrder: asyncHandler(async (request, response) => {
      response.json({ data: await service.getOrder(request.params.id) });
    }),
  };
}
