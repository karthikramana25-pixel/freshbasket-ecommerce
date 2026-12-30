import { asyncHandler } from '../middleware/asyncHandler.js';

function identityFromRequest(request) {
  return { userId: request.session?.userId || null, sessionId: request.sessionID || null };
}

export function createPaymentController(service) {
  return {
    status: asyncHandler(async (request, response) => {
      const result = await service.getOrderPaymentStatus(request.params.id, identityFromRequest(request));
      response.set('Cache-Control', 'no-store').json({ data: result });
    }),
    startRazorpay: asyncHandler(async (request, response) => {
      const result = await service.startRazorpayPayment(request.params.id, identityFromRequest(request));
      response.set('Cache-Control', 'no-store').json({ data: result });
    }),
    verify: asyncHandler(async (request, response) => {
      const result = await service.verifyCheckout({
        internalOrderId: request.params.id,
        ...request.validatedPayment,
      }, identityFromRequest(request));
      response.set('Cache-Control', 'no-store').json({ data: result });
    }),
    failed: asyncHandler(async (request, response) => {
      const result = await service.confirmFailedPayment({
        internalOrderId: request.params.id,
        ...request.validatedPaymentFailure,
      }, identityFromRequest(request));
      response.set('Cache-Control', 'no-store').json({ data: result });
    }),
    webhook: asyncHandler(async (request, response) => {
      if (!Buffer.isBuffer(request.body)) {
        return response.status(400).json({ error: { code: 'WEBHOOK_BODY_INVALID', message: 'Webhook body must be raw JSON bytes.' } });
      }
      const result = await service.processWebhook(
        request.body,
        request.get('X-Razorpay-Signature'),
        request.get('X-Razorpay-Event-Id'),
      );
      response.status(200).json({ data: result });
    }),
  };
}
