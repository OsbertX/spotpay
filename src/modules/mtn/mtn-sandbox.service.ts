import { randomUUID } from "node:crypto";
import { db } from "../../database/pool";
import { mtnClient, MtnPaymentStatus } from "../../providers/mtn/mtn.client";
import { normalizeGhanaMsisdn } from "../../providers/mtn/mtn.validation";

export class SandboxPaymentSubmissionError extends Error {
  constructor(public readonly paymentId: string, public readonly originalError: unknown) {
    super("MTN payment submission could not be confirmed");
    this.name = "SandboxPaymentSubmissionError";
  }
}

export type SandboxPaymentInput = {
  phone: string;
  amount: number;
  externalId: string;
  payerMessage?: string;
  payeeNote?: string;
};

export async function initiateSandboxPayment(input: SandboxPaymentInput) {
  const referenceId = randomUUID();
  const msisdn = normalizeGhanaMsisdn(input.phone);
  const amount = input.amount.toFixed(2);

  await db.query(
    `INSERT INTO mtn_sandbox_transactions
      (reference_id, external_id, payer_msisdn, amount, currency, status)
     VALUES ($1, $2, $3, $4, 'EUR', 'PENDING')`,
    [referenceId, input.externalId, msisdn, amount]
  );

  try {
    await mtnClient.requestToPay({
      referenceId,
      externalId: input.externalId,
      msisdn,
      amount,
      payerMessage: input.payerMessage ?? "SpotPay sandbox payment",
      payeeNote: input.payeeNote ?? "SpotPay test"
    });
    await db.query(
      "UPDATE mtn_sandbox_transactions SET status = 'PROCESSING', updated_at = NOW() WHERE reference_id = $1 AND status = 'PENDING'",
      [referenceId]
    );
    return { paymentId: referenceId, reference: input.externalId, status: "PENDING" as const, currency: "EUR" };
  } catch (error) {
    // A timeout may occur after MTN accepted the request. Keep it pending and verify this ID before retrying.
    await db.query(
      "UPDATE mtn_sandbox_transactions SET failure_message = $2, updated_at = NOW() WHERE reference_id = $1 AND status NOT IN ('SUCCESSFUL', 'FAILED')",
      [referenceId, error instanceof Error ? error.message : "MTN submission outcome is unknown"]
    );
    throw new SandboxPaymentSubmissionError(referenceId, error);
  }
}

function mapStatus(status: string): string {
  if (status === "SUCCESSFUL" || status === "FAILED") return status;
  return "PENDING";
}

export async function verifySandboxPayment(referenceId: string) {
  const existing = await db.query(
    "SELECT * FROM mtn_sandbox_transactions WHERE reference_id = $1",
    [referenceId]
  );
  if (!existing.rowCount) return null;

  const providerStatus: MtnPaymentStatus = await mtnClient.getRequestToPayStatus(referenceId);
  const status = mapStatus(providerStatus.status);
  await db.query(
    `UPDATE mtn_sandbox_transactions
     SET status = $2,
         provider_transaction_id = COALESCE($3, provider_transaction_id),
         failure_message = CASE WHEN $2 = 'FAILED' THEN COALESCE($4, 'Payment failed') ELSE failure_message END,
         paid_at = CASE WHEN $2 = 'SUCCESSFUL' THEN COALESCE(paid_at, NOW()) ELSE paid_at END,
         updated_at = NOW()
     WHERE reference_id = $1 AND status NOT IN ('SUCCESSFUL', 'FAILED')`,
    [referenceId, status, providerStatus.financialTransactionId ?? null, providerStatus.reason ?? null]
  );

  return {
    paymentId: referenceId,
    reference: existing.rows[0].external_id as string,
    status,
    amount: existing.rows[0].amount,
    currency: existing.rows[0].currency,
    providerTransactionId: providerStatus.financialTransactionId ?? null
  };
}
