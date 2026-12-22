import { randomUUID } from "node:crypto";
import { MtnClient, MtnPaymentStatus, mtnClient } from "./mtn/mtn.client";
import {
  PaymentProviderAdapter,
  ProviderPaymentRequest,
  ProviderPaymentResult,
  ProviderPaymentSubmission
} from "./payment-provider";

/**
 * MTN Developer Portal sandbox adapter. MTN's sandbox currently accepts EUR,
 * so this adapter deliberately rejects GHS ledger payments. It is not a live
 * production integration and must never be registered as the MTN_MOMO ledger adapter.
 */
export class MtnSandboxAdapter {
  readonly code = "MTN_MOMO_SANDBOX" as const;

  constructor(private readonly client: Pick<MtnClient, "requestToPay" | "getRequestToPayStatus"> = mtnClient) {}

  async initiate(request: ProviderPaymentRequest): Promise<ProviderPaymentSubmission> {
    if (request.currency !== "EUR") {
      throw new Error("MTN sandbox only supports EUR; GHS ledger payments cannot be sent to the sandbox.");
    }
    if (!Number.isSafeInteger(request.amountMinor) || request.amountMinor <= 0) {
      throw new Error("Provider amount must be a positive integer in minor units.");
    }

    const providerReference = randomUUID();
    await this.client.requestToPay({
      referenceId: providerReference,
      externalId: request.externalReference,
      msisdn: request.phone,
      amount: (request.amountMinor / 100).toFixed(2),
      payerMessage: (request.description || "SpotPay sandbox payment").slice(0, 160),
      payeeNote: "SpotPay sandbox"
    });
    return { providerReference, status: "PENDING" };
  }

  async getStatus(providerReference: string): Promise<ProviderPaymentResult> {
    const result: MtnPaymentStatus = await this.client.getRequestToPayStatus(providerReference);
    if (result.status === "SUCCESSFUL") {
      return { status: "SUCCESSFUL", providerTransactionId: result.financialTransactionId };
    }
    if (result.status === "FAILED") {
      return {
        status: "FAILED",
        providerTransactionId: result.financialTransactionId,
        failureCode: "MTN_PAYMENT_FAILED",
        failureMessage: result.reason || "MTN sandbox payment failed."
      };
    }
    return { status: "PENDING", providerTransactionId: result.financialTransactionId };
  }
}
