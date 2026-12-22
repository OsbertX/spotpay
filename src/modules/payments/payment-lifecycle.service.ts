import { db } from "../../database/pool";
import { canTransitionPayment, paymentStatusEventType, PaymentStatus } from "./payment-lifecycle";

export class InvalidPaymentTransitionError extends Error {
  constructor(current: PaymentStatus, next: PaymentStatus) {
    super(`Payment cannot transition from ${current} to ${next}.`);
    this.name = "InvalidPaymentTransitionError";
  }
}

export interface PaymentStatusUpdate {
  paymentId: string;
  status: PaymentStatus;
  source: "PROVIDER" | "RECONCILIATION" | "ADMIN";
  providerReference?: string;
  providerTransactionId?: string;
  failureCode?: string;
  failureMessage?: string;
}

/**
 * Applies a verified provider/reconciliation result. Callers must authenticate the
 * provider response before invoking this function; this service never contacts a provider.
 */
export async function applyPaymentStatusUpdate(input: PaymentStatusUpdate) {
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    const selected = await client.query(
      `SELECT p.id, p.application_id, p.external_reference, p.provider, p.payer_msisdn,
              p.amount_minor, p.currency, p.status, p.description, p.metadata,
              p.provider_reference, p.provider_transaction_id, p.failure_code,
              p.failure_message, p.created_at, p.updated_at, a.webhook_url
       FROM payments p
       JOIN applications a ON a.id = p.application_id
       WHERE p.id = $1
       FOR UPDATE OF p`,
      [input.paymentId]
    );
    if (!selected.rowCount) {
      await client.query("ROLLBACK");
      return null;
    }

    const current = selected.rows[0];
    const currentStatus = current.status as PaymentStatus;
    if (!canTransitionPayment(currentStatus, input.status)) {
      throw new InvalidPaymentTransitionError(currentStatus, input.status);
    }
    if (currentStatus === input.status) {
      await client.query("COMMIT");
      return { payment: current, changed: false };
    }

    const updated = await client.query(
      `UPDATE payments
       SET status = $2,
           provider_reference = COALESCE($3, provider_reference),
           provider_transaction_id = COALESCE($4, provider_transaction_id),
           failure_code = CASE WHEN $2 = 'FAILED' THEN $5 ELSE NULL END,
           failure_message = CASE WHEN $2 = 'FAILED' THEN $6 ELSE NULL END,
           paid_at = CASE WHEN $2 = 'SUCCESSFUL' THEN COALESCE(paid_at, NOW()) ELSE paid_at END,
           updated_at = NOW()
       WHERE id = $1
       RETURNING id, application_id, external_reference, provider, payer_msisdn,
                 amount_minor, currency, status, provider_reference, provider_transaction_id,
                 description, metadata, failure_code, failure_message, created_at, updated_at, paid_at`,
      [input.paymentId, input.status, input.providerReference ?? null,
       input.providerTransactionId ?? null, input.failureCode ?? null, input.failureMessage ?? null]
    );
    const payment = updated.rows[0];
    const eventType = paymentStatusEventType(input.status);
    const payload = {
      id: payment.id,
      type: eventType,
      createdAt: new Date().toISOString(),
      data: {
        id: payment.id,
        externalReference: payment.external_reference,
        provider: payment.provider,
        phone: payment.payer_msisdn,
        amountMinor: payment.amount_minor,
        currency: payment.currency,
        status: payment.status,
        providerReference: payment.provider_reference,
        providerTransactionId: payment.provider_transaction_id,
        failureCode: payment.failure_code,
        failureMessage: payment.failure_message,
        paidAt: payment.paid_at,
        metadata: payment.metadata
      }
    };

    await client.query(
      "INSERT INTO payment_events (payment_id, event_type, source, payload) VALUES ($1, $2, $3, $4)",
      [payment.id, eventType.toUpperCase().replaceAll(".", "_"), input.source, JSON.stringify(payload)]
    );
    if (current.webhook_url) {
      await client.query(
        `INSERT INTO webhook_deliveries (payment_id, application_id, event_type, destination_url, payload)
         VALUES ($1, $2, $3, $4, $5)`,
        [payment.id, payment.application_id, eventType, current.webhook_url, JSON.stringify(payload)]
      );
    }
    await client.query("COMMIT");
    return { payment, changed: true };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
