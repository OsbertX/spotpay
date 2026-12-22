import { describe, expect, it } from "vitest";
import { normalizeGhanaMsisdn, sandboxPaymentSchema } from "../src/providers/mtn/mtn.validation";

describe("normalizeGhanaMsisdn", () => {
  it("converts a local Ghana mobile number to international format", () => {
    expect(normalizeGhanaMsisdn("024 123 4567")).toBe("233241234567");
  });

  it("accepts an already international Ghana mobile number", () => {
    expect(normalizeGhanaMsisdn("+233 24 123 4567")).toBe("233241234567");
  });

  it("rejects numbers that are not Ghana MSISDNs", () => {
    expect(() => normalizeGhanaMsisdn("12345")).toThrow(/valid Ghana mobile number/);
  });
});

describe("sandboxPaymentSchema", () => {
  it("normalizes a numeric amount supplied as a string", () => {
    const parsed = sandboxPaymentSchema.parse({
      phone: "0241234567",
      amount: "12.5",
      externalId: "SPOTPAY-TEST-1"
    });
    expect(parsed.amount).toBe(12.5);
  });

  it("rejects zero and negative amounts", () => {
    expect(sandboxPaymentSchema.safeParse({
      phone: "0241234567",
      amount: 0,
      externalId: "SPOTPAY-TEST-2"
    }).success).toBe(false);
  });
});
