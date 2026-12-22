export type ProviderCode = "MTN_MOMO" | "TELECEL_CASH" | "AT_MONEY";
export type ProviderPaymentStatus = "PENDING" | "PROCESSING" | "SUCCESSFUL" | "FAILED";

export interface ProviderPaymentRequest {
  paymentId: string;
  externalReference: string;
  phone: string;
  amountMinor: number;
  currency: string;
  description?: string;
}

export interface ProviderPaymentSubmission {
  providerReference: string;
  status: "PENDING" | "PROCESSING";
}

export interface ProviderPaymentResult {
  status: ProviderPaymentStatus;
  providerTransactionId?: string;
  failureCode?: string;
  failureMessage?: string;
}

/**
 * Provider adapters normalize provider-specific APIs into SpotPay's payment model.
 * Implementations must preserve provider references and must not treat a timeout
 * as a confirmed failure; callers should reconcile using the same reference.
 */
export interface PaymentProviderAdapter {
  readonly code: ProviderCode;
  initiate(request: ProviderPaymentRequest): Promise<ProviderPaymentSubmission>;
  getStatus(providerReference: string): Promise<ProviderPaymentResult>;
}
