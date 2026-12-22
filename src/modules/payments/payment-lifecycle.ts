export type PaymentStatus =
  | "PENDING"
  | "PROCESSING"
  | "SUCCESSFUL"
  | "FAILED"
  | "EXPIRED"
  | "CANCELLED";

const transitions: Record<PaymentStatus, readonly PaymentStatus[]> = {
  PENDING: ["PROCESSING", "SUCCESSFUL", "FAILED", "EXPIRED", "CANCELLED"],
  PROCESSING: ["SUCCESSFUL", "FAILED", "EXPIRED", "CANCELLED"],
  SUCCESSFUL: [],
  FAILED: [],
  EXPIRED: [],
  CANCELLED: []
};

export function canTransitionPayment(current: PaymentStatus, next: PaymentStatus): boolean {
  return current === next || transitions[current].includes(next);
}

export function paymentStatusEventType(status: PaymentStatus): string {
  const events: Record<PaymentStatus, string> = {
    PENDING: "payment.pending",
    PROCESSING: "payment.processing",
    SUCCESSFUL: "payment.succeeded",
    FAILED: "payment.failed",
    EXPIRED: "payment.expired",
    CANCELLED: "payment.cancelled"
  };
  return events[status];
}
