import { z } from "zod";

export function normalizeGhanaMsisdn(input: string): string {
  const digits = input.replace(/[\s()+-]/g, "");
  const international = digits.startsWith("0") ? `233${digits.slice(1)}` : digits;
  if (!/^233\d{9}$/.test(international)) {
    throw new Error("Enter a valid Ghana mobile number, e.g. 0241234567 or 233241234567");
  }
  return international;
}

export const sandboxPaymentSchema = z.object({
  phone: z.string().min(9).max(20),
  amount: z.union([z.string(), z.number()]).transform((value) => Number(value)),
  externalId: z.string().trim().min(1).max(100),
  payerMessage: z.string().trim().max(160).optional(),
  payeeNote: z.string().trim().max(160).optional()
}).superRefine((value, context) => {
  if (!Number.isFinite(value.amount) || value.amount <= 0 || value.amount > 10000) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["amount"],
      message: "Sandbox amount must be greater than 0 and no more than 10000 EUR."
    });
  }
});
