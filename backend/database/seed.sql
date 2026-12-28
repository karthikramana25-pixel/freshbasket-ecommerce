BEGIN;

INSERT INTO categories (id, name, image_url) VALUES
  ('vegetables', 'Vegetables', '/images/carrots.jpg'),
  ('fruits', 'Fruits', '/images/fruit-mix.jpg'),
  ('dairy-products', 'Dairy Products', '/images/milk.jpg'),
  ('groceries', 'Groceries', '/images/groceries.jpg')
ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, image_url = EXCLUDED.image_url, updated_at = now();

INSERT INTO products
  (id, category_id, name, size, note, description, image_url, price, stock_quantity, is_active)
VALUES
  ('tomatoes', 'vegetables', 'Heirloom Tomatoes', '500 g', 'Certified organic', 'Juicy, sun-ripened heirloom tomatoes grown without synthetic pesticides. Perfect for salads, sauces and slow roasting.', '/images/tomatoes.jpg', 85.00, 100, true),
  ('spinach', 'vegetables', 'Baby Spinach', '250 g', 'Certified organic', 'Tender, certified organic baby spinach picked fresh for everyday meals.', '/images/spinach.jpg', 60.00, 100, true),
  ('strawberries', 'fruits', 'Strawberries', '250 g', 'Picked ripe', 'Sweet strawberries picked ripe from the farm.', '/images/strawberries.jpg', 180.00, 100, true),
  ('carrots', 'vegetables', 'Organic Carrots', '1 kg', 'Farm bunch', 'Crisp organic carrots harvested in a fresh farm bunch.', '/images/carrots.jpg', 55.00, 100, true),
  ('fruit-mix', 'fruits', 'Seasonal Fruit Mix', '1 kg', 'Mixed selection', 'A fresh seasonal mix of carefully selected fruit.', '/images/fruit-mix.jpg', 320.00, 100, true),
  ('milk', 'dairy-products', 'Farm Fresh Milk', '1 L', 'Chilled', 'Fresh farm milk, chilled and delivered cold.', '/images/milk.jpg', 70.00, 100, true)
ON CONFLICT (id) DO UPDATE SET
  category_id = EXCLUDED.category_id,
  name = EXCLUDED.name,
  size = EXCLUDED.size,
  note = EXCLUDED.note,
  description = EXCLUDED.description,
  image_url = EXCLUDED.image_url,
  price = EXCLUDED.price,
  stock_quantity = EXCLUDED.stock_quantity,
  is_active = EXCLUDED.is_active,
  updated_at = now();

INSERT INTO coupons (code, discount_percent, is_active)
VALUES ('HARVEST20', 20.00, true)
ON CONFLICT (code) DO UPDATE SET discount_percent = EXCLUDED.discount_percent, is_active = EXCLUDED.is_active;

COMMIT;
