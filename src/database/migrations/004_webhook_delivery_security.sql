ALTER TABLE applications
  ADD COLUMN IF NOT EXISTS webhook_secret_encrypted TEXT;

ALTER TABLE webhook_deliveries
  ADD COLUMN IF NOT EXISTS lease_until TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS terminal_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_webhook_deliveries_claim
  ON webhook_deliveries (next_attempt_at, created_at)
  WHERE delivered_at IS NULL AND terminal_at IS NULL;
