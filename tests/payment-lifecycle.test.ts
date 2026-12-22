import { describe, expect, it } from "vitest";
import { canTransitionPayment, paymentStatusEventType, PaymentStatus } from "../src/modules/payments/payment-lifecycle";

describe("payment lifecycle", () => {
  it("allows forward progress from pending and processing", () => {
    expect(canTransitionPayment("PENDING", "PROCESSING")).toBe(true);
    expect(canTransitionPayment("PENDING", "SUCCESSFUL")).toBe(true);
    expect(canTransitionPayment("PROCESSING", "FAILED")).toBe(true);
  });

  it("allows idempotent repeats of the current status", () => {
    const statuses: PaymentStatus[] = ["PENDING", "PROCESSING", "SUCCESSFUL", "FAILED", "EXPIRED", "CANCELLED"];
    for (const status of statuses) expect(canTransitionPayment(status, status)).toBe(true);
  });

  it("prevents terminal-state changes and backwards transitions", () => {
    expect(canTransitionPayment("SUCCESSFUL", "FAILED")).toBe(false);
    expect(canTransitionPayment("FAILED", "SUCCESSFUL")).toBe(false);
    expect(canTransitionPayment("EXPIRED", "PROCESSING")).toBe(false);
    expect(canTransitionPayment("PROCESSING", "PENDING")).toBe(false);
  });

  it("maps final states to stable webhook event names", () => {
    expect(paymentStatusEventType("SUCCESSFUL")).toBe("payment.succeeded");
    expect(paymentStatusEventType("FAILED")).toBe("payment.failed");
    expect(paymentStatusEventType("EXPIRED")).toBe("payment.expired");
  });
});
