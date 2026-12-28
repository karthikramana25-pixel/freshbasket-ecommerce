# SK Organics storefront

A responsive five-page organic grocery storefront built with React, Vite, JavaScript, CSS, and React Router. Product data is mocked in the frontend; cart contents persist in `localStorage`.

## Pages and interactions

- Home page with category links, featured products, promotions, and reviews.
- Product listing with search and category filters.
- Product details with quantity selection, add to cart, and buy now.
- Shopping cart with quantity updates, item removal, delivery, discount, and total.
- Checkout with delivery address validation, delivery slot and payment method selection, order summary, and a mock order confirmation.

No backend or payment gateway is connected. Checkout only displays a local confirmation.

## Run locally

Install Node.js (the current LTS release includes npm), then from this directory run:

```bash
npm install
npm run dev
```

Open the local URL printed by Vite. To create and preview a production build:

```bash
npm run build
npm run preview
```

## Project structure

```text
src/
  components/    Header, Footer, ProductCard, QuantityControl, OrderSummary
  context/       CartContext and localStorage persistence
  data/          Mock products and categories
  pages/          Home, Products, ProductDetails, Cart, Checkout
  styles/         Shared and responsive page styling
public/images/   Produce crops taken from the provided design screenshots
```

Original screenshots remain in the parent project's `design/` directory and are not modified.
