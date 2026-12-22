import { describe, expect, it } from "vitest";
import { createPaymentSchema, paymentIdSchema, paymentListQuerySchema } from "../src/modules/payments/payment.validation";

describe("createPaymentSchema", () => {
  const valid = {
    provider: "MTN_MOMO",
    phone: "0241234567",
    amountMinor: 1250,
    externalReference: "ORDER-1001"
  };

  it("normalizes a Ghana number and defaults currency and metadata", () => {
    const parsed = createPaymentSchema.parse(valid);
    expect(parsed.phone).toBe("233241234567");
    expect(parsed.currency).toBe("GHS");
    expect(parsed.metadata).toEqual({});
  });

  it("rejects fractional or zero minor-unit amounts", () => {
    expect(createPaymentSchema.safeParse({ ...valid, amountMinor: 0 }).success).toBe(false);
    expect(createPaymentSchema.safeParse({ ...valid, amountMinor: 1.5 }).success).toBe(false);
  });

  it("rejects currencies outside the Ghana cedi ledger", () => {
    expect(createPaymentSchema.safeParse({ ...valid, currency: "EUR" }).success).toBe(false);
  });

  it("rejects invalid Ghana phone numbers", () => {
    expect(createPaymentSchema.safeParse({ ...valid, phone: "12345" }).success).toBe(false);
  });
});

describe("paymentListQuerySchema", () => {
  it("coerces and bounds pagination parameters", () => {
    expect(paymentListQuerySchema.parse({ limit: "10", offset: "20" })).toMatchObject({ limit: 10, offset: 20 });
    expect(paymentListQuerySchema.safeParse({ limit: "500" }).success).toBe(false);
  });
});

describe("paymentIdSchema", () => {
  it("accepts UUIDs and rejects arbitrary identifiers", () => {
    expect(paymentIdSchema.safeParse("c3f9f18d-3f47-44ce-bc99-1c04a970c901").success).toBe(true);
    expect(paymentIdSchema.safeParse("not-a-uuid").success).toBe(false);
  });
});
