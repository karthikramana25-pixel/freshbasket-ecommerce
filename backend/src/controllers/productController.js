import { asyncHandler } from '../middleware/asyncHandler.js';

export function createProductController(service) {
  return {
    getCategories: asyncHandler(async (request, response) => {
      response.json({ data: await service.getCategories() });
    }),
    getProducts: asyncHandler(async (request, response) => {
      response.json({ data: await service.getProducts({
        category: request.query.category?.trim() || null,
        search: request.query.search?.trim() || null,
      }) });
    }),
    getProduct: asyncHandler(async (request, response) => {
      response.json({ data: await service.getProduct(request.params.id) });
    }),
  };
}
