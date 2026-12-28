BEGIN;

CREATE TABLE IF NOT EXISTS categories (
  id text PRIMARY KEY,
  name text NOT NULL UNIQUE,
  image_url text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT categories_id_format CHECK (id ~ '^[a-z0-9-]+$')
);

CREATE TABLE IF NOT EXISTS products (
  id text PRIMARY KEY,
  category_id text NOT NULL REFERENCES categories(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  name text NOT NULL,
  size text NOT NULL,
  note text NOT NULL DEFAULT '',
  description text NOT NULL DEFAULT '',
  image_url text NOT NULL,
  price numeric(10, 2) NOT NULL CHECK (price >= 0),
  stock_quantity integer NOT NULL DEFAULT 0 CHECK (stock_quantity >= 0),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT products_id_format CHECK (id ~ '^[a-z0-9-]+$')
);

CREATE TABLE IF NOT EXISTS coupons (
  code text PRIMARY KEY,
  discount_percent numeric(5, 2) NOT NULL CHECK (discount_percent > 0 AND discount_percent <= 100),
  is_active boolean NOT NULL DEFAULT true,
  starts_at timestamptz,
  expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT coupons_valid_window CHECK (expires_at IS NULL OR starts_at IS NULL OR expires_at > starts_at)
);

CREATE TABLE IF NOT EXISTS addresses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name text NOT NULL CHECK (length(trim(full_name)) BETWEEN 1 AND 120),
  phone text NOT NULL CHECK (length(trim(phone)) BETWEEN 7 AND 20),
  line1 text NOT NULL CHECK (length(trim(line1)) BETWEEN 1 AND 250),
  city text NOT NULL CHECK (length(trim(city)) BETWEEN 1 AND 100),
  postal_code text NOT NULL CHECK (postal_code ~ '^[0-9]{6}$'),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  address_id uuid NOT NULL UNIQUE REFERENCES addresses(id) ON UPDATE RESTRICT ON DELETE RESTRICT,
  order_status text NOT NULL DEFAULT 'placed' CHECK (order_status IN ('placed', 'cancelled', 'fulfilled')),
  payment_method text NOT NULL CHECK (payment_method = 'cash_on_delivery'),
  payment_status text NOT NULL DEFAULT 'pending' CHECK (payment_status IN ('pending', 'paid', 'failed', 'refunded')),
  discount_code text REFERENCES coupons(code) ON UPDATE CASCADE ON DELETE RESTRICT,
  subtotal numeric(10, 2) NOT NULL CHECK (subtotal >= 0),
  delivery_fee numeric(10, 2) NOT NULL CHECK (delivery_fee >= 0),
  discount_amount numeric(10, 2) NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
  total numeric(10, 2) NOT NULL CHECK (total >= 0),
  currency char(3) NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
  delivery_slot text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT orders_total_matches_components CHECK (total = subtotal + delivery_fee - discount_amount),
  CONSTRAINT orders_discount_not_over_subtotal CHECK (discount_amount <= subtotal)
);

CREATE TABLE IF NOT EXISTS order_items (
  order_id uuid NOT NULL REFERENCES orders(id) ON UPDATE RESTRICT ON DELETE CASCADE,
  product_id text NOT NULL REFERENCES products(id) ON UPDATE RESTRICT ON DELETE RESTRICT,
  product_name text NOT NULL,
  quantity integer NOT NULL CHECK (quantity BETWEEN 1 AND 99),
  unit_price numeric(10, 2) NOT NULL CHECK (unit_price >= 0),
  line_total numeric(10, 2) NOT NULL CHECK (line_total = unit_price * quantity),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (order_id, product_id)
);

CREATE TABLE IF NOT EXISTS idempotency_keys (
  key text PRIMARY KEY CHECK (length(key) BETWEEN 16 AND 128),
  request_hash char(64) NOT NULL,
  order_id uuid UNIQUE REFERENCES orders(id) ON UPDATE RESTRICT ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS products_active_category_idx ON products(category_id, name) WHERE is_active;
CREATE INDEX IF NOT EXISTS products_active_name_idx ON products(name) WHERE is_active;
CREATE INDEX IF NOT EXISTS orders_created_at_idx ON orders(created_at DESC);
CREATE INDEX IF NOT EXISTS order_items_product_idx ON order_items(product_id);
CREATE INDEX IF NOT EXISTS idempotency_keys_created_at_idx ON idempotency_keys(created_at);

CREATE OR REPLACE FUNCTION reject_address_snapshot_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Order address snapshots are immutable' USING ERRCODE = '55000';
END;
$$;

DROP TRIGGER IF EXISTS addresses_immutable_snapshot ON addresses;
CREATE TRIGGER addresses_immutable_snapshot
BEFORE UPDATE OR DELETE ON addresses
FOR EACH ROW EXECUTE FUNCTION reject_address_snapshot_mutation();

COMMIT;
