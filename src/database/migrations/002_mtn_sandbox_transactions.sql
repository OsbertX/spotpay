CREATE TABLE IF NOT EXISTS mtn_sandbox_transactions (
  reference_id UUID PRIMARY KEY,
  external_id VARCHAR(100) NOT NULL UNIQUE,
  payer_msisdn VARCHAR(15) NOT NULL,
  amount NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
  currency CHAR(3) NOT NULL DEFAULT 'EUR' CHECK (currency = 'EUR'),
  status VARCHAR(20) NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING', 'PROCESSING', 'SUCCESSFUL', 'FAILED')),
  provider_transaction_id VARCHAR(120),
  failure_message TEXT,
  paid_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_mtn_sandbox_transactions_status_created
  ON mtn_sandbox_transactions (status, created_at);
