import { createHash } from "node:crypto";
import { db } from "../../database/pool";
import { CreatePaymentInput } from "./payment.validation";

export class IdempotencyConflictError extends Error {
  constructor() {
    super("The idempotency key has already been used with a different request.");
    this.name = "IdempotencyConflictError";
  }
}

export class ExternalReferenceConflictError extends Error {
  constructor() {
    super("The external reference already exists for this application.");
    this.name = "ExternalReferenceConflictError";
  }
}

export function hashPaymentRequest(input: CreatePaymentInput): string {
  return createHash("sha256").update(JSON.stringify({
    provider: input.provider,
    phone: input.phone,
    amountMinor: input.amountMinor,
    currency: input.currency,
    externalReference: input.externalReference,
    description: input.description ?? null,
    metadata: input.metadata
  })).digest("hex");
}

export async function createPaymentIntent(applicationId: string, idempotencyKey: string, input: CreatePaymentInput) {
  const requestHash = hashPaymentRequest(input);
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    const inserted = await client.query(
      `INSERT INTO payments
        (application_id, external_reference, idempotency_key, request_hash, provider,
         payer_msisdn, amount_minor, currency, status, description, metadata)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'PENDING', $9, $10)
       ON CONFLICT (application_id, idempotency_key) DO NOTHING
       RETURNING id, application_id, external_reference, provider, payer_msisdn,
                 amount_minor, currency, status, description, metadata, created_at, updated_at`,
      [applicationId, input.externalReference, idempotencyKey, requestHash, input.provider,
       input.phone, input.amountMinor, input.currency, input.description ?? null, JSON.stringify(input.metadata)]
    );

    if (inserted.rowCount) {
      const payment = inserted.rows[0];
      await client.query(
        "INSERT INTO payment_events (payment_id, event_type, source, payload) VALUES ($1, 'PAYMENT_INTENT_CREATED', 'API', $2)",
        [payment.id, JSON.stringify({ provider: input.provider, externalReference: input.externalReference })]
      );
      await client.query(
        `INSERT INTO webhook_deliveries (payment_id, application_id, event_type, destination_url, payload)
         SELECT $1, id, 'payment.intent.created', webhook_url, $2
         FROM applications WHERE id = $3 AND webhook_url IS NOT NULL`,
        [payment.id, JSON.stringify({
          id: payment.id,
          type: "payment.intent.created",
          createdAt: payment.created_at,
          data: {
            id: payment.id,
            externalReference: payment.external_reference,
            provider: payment.provider,
            phone: payment.payer_msisdn,
            amountMinor: payment.amount_minor,
            currency: payment.currency,
            status: payment.status,
            description: payment.description,
            metadata: payment.metadata
          }
        }), applicationId]
      );
      await client.query("COMMIT");
      return { payment, replayed: false };
    }

    const existing = await client.query(
      `SELECT id, application_id, external_reference, request_hash, provider, payer_msisdn,
              amount_minor, currency, status, description, metadata, created_at, updated_at
       FROM payments WHERE application_id = $1 AND idempotency_key = $2 FOR UPDATE`,
      [applicationId, idempotencyKey]
    );
    if (!existing.rowCount) {
      throw new Error("Unable to resolve idempotency record.");
    }
    const stored = existing.rows[0];
    if (stored.request_hash !== requestHash) {
      throw new IdempotencyConflictError();
    }
    const { request_hash: _requestHash, ...payment } = stored;
    await client.query("COMMIT");
    return { payment, replayed: true };
  } catch (error) {
    await client.query("ROLLBACK");
    if (typeof error === "object" && error !== null && "code" in error && error.code === "23505") {
      throw new ExternalReferenceConflictError();
    }
    throw error;
  } finally {
    client.release();
  }
}

export async function getApplicationPayment(applicationId: string, paymentId: string) {
  const result = await db.query(
    `SELECT id, external_reference, provider, payer_msisdn, amount_minor, currency,
            status, provider_reference, provider_transaction_id, description, metadata,
            failure_code, failure_message, expires_at, paid_at, fulfilled_at, created_at, updated_at
     FROM payments WHERE id = $1 AND application_id = $2`,
    [paymentId, applicationId]
  );
  return result.rows[0] ?? null;
}

export async function listApplicationPayments(applicationId: string, limit: number, offset: number, status?: string) {
  const result = await db.query(
    `SELECT id, external_reference, provider, payer_msisdn, amount_minor, currency,
            status, provider_reference, provider_transaction_id, description,
            failure_code, failure_message, expires_at, paid_at, created_at, updated_at
     FROM payments
     WHERE application_id = $1 AND ($2::text IS NULL OR status = $2)
     ORDER BY created_at DESC, id DESC
     LIMIT $3 OFFSET $4`,
    [applicationId, status ?? null, limit, offset]
  );
  return result.rows;
}
