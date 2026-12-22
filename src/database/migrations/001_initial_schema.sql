CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS applications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug VARCHAR(64) NOT NULL UNIQUE,
  name VARCHAR(120) NOT NULL,
  api_key_hash TEXT NOT NULL,
  webhook_url TEXT,
  webhook_secret_hash TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id UUID NOT NULL REFERENCES applications(id),
  external_reference VARCHAR(120) NOT NULL,
  idempotency_key VARCHAR(160) NOT NULL,
  provider VARCHAR(24) NOT NULL CHECK (provider IN ('MTN_MOMO', 'TELECEL_CASH', 'AT_MONEY')),
  payer_msisdn VARCHAR(15) NOT NULL,
  amount_minor BIGINT NOT NULL CHECK (amount_minor > 0),
  currency CHAR(3) NOT NULL DEFAULT 'GHS',
  status VARCHAR(20) NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING', 'PROCESSING', 'SUCCESSFUL', 'FAILED', 'EXPIRED', 'CANCELLED')),
  provider_reference VARCHAR(120),
  provider_transaction_id VARCHAR(120),
  description VARCHAR(160),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  failure_code VARCHAR(80),
  failure_message TEXT,
  expires_at TIMESTAMPTZ,
  paid_at TIMESTAMPTZ,
  fulfilled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (application_id, external_reference),
  UNIQUE (application_id, idempotency_key)
);

CREATE INDEX IF NOT EXISTS idx_payments_status_created
  ON payments (status, created_at);
CREATE INDEX IF NOT EXISTS idx_payments_provider_reference
  ON payments (provider, provider_reference);

CREATE TABLE IF NOT EXISTS payment_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_id UUID NOT NULL REFERENCES payments(id),
  event_type VARCHAR(80) NOT NULL,
  source VARCHAR(40) NOT NULL,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_payment_events_payment_created
  ON payment_events (payment_id, created_at);

CREATE TABLE IF NOT EXISTS webhook_deliveries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_id UUID NOT NULL REFERENCES payments(id),
  application_id UUID NOT NULL REFERENCES applications(id),
  event_type VARCHAR(80) NOT NULL,
  destination_url TEXT NOT NULL,
  payload JSONB NOT NULL,
  attempt_count INTEGER NOT NULL DEFAULT 0,
  next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  delivered_at TIMESTAMPTZ,
  last_http_status INTEGER,
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_webhook_deliveries_pending
  ON webhook_deliveries (next_attempt_at)
  WHERE delivered_at IS NULL;
