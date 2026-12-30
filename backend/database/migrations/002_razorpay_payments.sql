BEGIN;

ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS user_id uuid REFERENCES users(id) ON UPDATE RESTRICT ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS guest_session_id varchar(128),
  ADD COLUMN IF NOT EXISTS payment_expires_at timestamptz;

ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_payment_method_check;
ALTER TABLE orders ADD CONSTRAINT orders_payment_method_check
  CHECK (payment_method IN ('cash_on_delivery', 'razorpay'));

ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_order_status_check;
ALTER TABLE orders ADD CONSTRAINT orders_order_status_check
  CHECK (order_status IN ('payment_pending', 'placed', 'cancelled', 'fulfilled'));

ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_payment_status_check;
ALTER TABLE orders ADD CONSTRAINT orders_payment_status_check
  CHECK (payment_status IN ('pending', 'paid', 'failed', 'refund_pending', 'refunded'));

ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_owner_check;
ALTER TABLE orders ADD CONSTRAINT orders_owner_check
  CHECK (user_id IS NULL OR guest_session_id IS NULL);

CREATE INDEX IF NOT EXISTS orders_user_created_idx ON orders(user_id, created_at DESC) WHERE user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS orders_pending_payment_expiry_idx
  ON orders(payment_expires_at) WHERE payment_method = 'razorpay' AND order_status = 'payment_pending';

CREATE TABLE IF NOT EXISTS payment_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES orders(id) ON UPDATE RESTRICT ON DELETE CASCADE,
  provider text NOT NULL CHECK (provider = 'razorpay'),
  provider_order_id text UNIQUE,
  provider_payment_id text UNIQUE,
  provider_refund_id text UNIQUE,
  amount_paise bigint NOT NULL CHECK (amount_paise > 0),
  currency char(3) NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
  status text NOT NULL CHECK (status IN ('creating', 'created', 'failed', 'captured', 'expired', 'refund_pending', 'refunded')),
  idempotency_key text NOT NULL UNIQUE,
  failure_code text,
  failure_description text,
  failed_at timestamptz,
  captured_at timestamptz,
  refunded_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE payment_attempts ADD COLUMN IF NOT EXISTS provider_refund_id text UNIQUE;
ALTER TABLE payment_attempts ADD COLUMN IF NOT EXISTS failed_at timestamptz;
ALTER TABLE payment_attempts ADD COLUMN IF NOT EXISTS captured_at timestamptz;
ALTER TABLE payment_attempts ADD COLUMN IF NOT EXISTS refunded_at timestamptz;

CREATE INDEX IF NOT EXISTS payment_attempts_order_created_idx ON payment_attempts(order_id, created_at DESC);

CREATE TABLE IF NOT EXISTS payment_webhook_events (
  event_id text PRIMARY KEY,
  event_type text NOT NULL,
  processed_at timestamptz NOT NULL DEFAULT now()
);

COMMIT;
