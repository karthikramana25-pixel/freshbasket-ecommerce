import { AppError } from '../middleware/appError.js';
import { findProductById, listCategories, listProducts } from '../models/productModel.js';

export function createProductService(database) {
  return {
    getCategories: () => listCategories(database),
    getProducts: (filters) => listProducts(database, filters),
    async getProduct(id) {
      const product = await findProductById(database, id);
      if (!product) throw new AppError(404, 'PRODUCT_NOT_FOUND', 'Product was not found.');
      return product;
    },
  };
}
