ALTER TABLE payments ADD COLUMN IF NOT EXISTS request_hash TEXT;

CREATE INDEX IF NOT EXISTS idx_payments_application_created
  ON payments (application_id, created_at DESC);
