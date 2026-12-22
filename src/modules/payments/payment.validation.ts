import { z } from "zod";
import { normalizeGhanaMsisdn } from "../../providers/mtn/mtn.validation";

export const createPaymentSchema = z.object({
  provider: z.enum(["MTN_MOMO", "TELECEL_CASH", "AT_MONEY"]),
  phone: z.string().trim().min(9).max(20)
    .refine((value) => {
      try { normalizeGhanaMsisdn(value); return true; } catch { return false; }
    }, "Enter a valid Ghana mobile number.")
    .transform(normalizeGhanaMsisdn),
  amountMinor: z.number().int().positive().max(100000000),
  currency: z.literal("GHS").default("GHS"),
  externalReference: z.string().trim().min(1).max(120),
  description: z.string().trim().max(160).optional(),
  metadata: z.record(z.string(), z.unknown()).optional()
}).transform((value) => ({
  ...value,
  phone: value.phone,
  metadata: value.metadata ?? {}
}));

export type CreatePaymentInput = z.output<typeof createPaymentSchema>;

export const paymentListQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(25),
  offset: z.coerce.number().int().min(0).max(100000).default(0),
  status: z.enum(["PENDING", "PROCESSING", "SUCCESSFUL", "FAILED", "EXPIRED", "CANCELLED"]).optional()
});

export const paymentIdSchema = z.uuid();
