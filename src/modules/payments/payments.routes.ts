import { Router } from "express";
import { requireApplication } from "../applications/application-auth";
import {
  createPaymentSchema,
  paymentIdSchema,
  paymentListQuerySchema
} from "./payment.validation";
import {
  createPaymentIntent,
  ExternalReferenceConflictError,
  getApplicationPayment,
  IdempotencyConflictError,
  listApplicationPayments
} from "./payment.service";

export const paymentsRouter = Router();
paymentsRouter.use(requireApplication);

paymentsRouter.post("/", async (req, res, next) => {
  const idempotencyKey = req.header("idempotency-key")?.trim() ?? "";
  if (idempotencyKey.length < 8 || idempotencyKey.length > 160) {
    res.status(400).json({
      error: { code: "INVALID_IDEMPOTENCY_KEY", message: "Provide an Idempotency-Key between 8 and 160 characters." }
    });
    return;
  }

  const parsed = createPaymentSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: { code: "VALIDATION_ERROR", details: parsed.error.flatten() } });
    return;
  }

  try {
    const result = await createPaymentIntent(req.application!.id, idempotencyKey, parsed.data);
    res.status(result.replayed ? 200 : 201).json({
      message: result.replayed
        ? "Existing payment intent returned; no duplicate was created."
        : "Payment intent recorded. Provider processing is not enabled on this endpoint yet.",
      data: result.payment,
      idempotentReplay: result.replayed,
      providerDispatch: "NOT_ENABLED"
    });
  } catch (error) {
    if (error instanceof IdempotencyConflictError) {
      res.status(409).json({ error: { code: "IDEMPOTENCY_KEY_REUSED", message: error.message } });
      return;
    }
    if (error instanceof ExternalReferenceConflictError) {
      res.status(409).json({ error: { code: "EXTERNAL_REFERENCE_EXISTS", message: error.message } });
      return;
    }
    next(error);
  }
});

paymentsRouter.get("/", async (req, res, next) => {
  const parsed = paymentListQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: { code: "VALIDATION_ERROR", details: parsed.error.flatten() } });
    return;
  }
  try {
    const payments = await listApplicationPayments(
      req.application!.id, parsed.data.limit, parsed.data.offset, parsed.data.status
    );
    res.status(200).json({
      data: payments,
      pagination: { limit: parsed.data.limit, offset: parsed.data.offset, returned: payments.length }
    });
  } catch (error) {
    next(error);
  }
});

paymentsRouter.get("/:paymentId", async (req, res, next) => {
  const rawId = req.params.paymentId;
  const paymentId = Array.isArray(rawId) ? rawId[0] : rawId;
  const parsedId = paymentIdSchema.safeParse(paymentId);
  if (!parsedId.success) {
    res.status(400).json({ error: { code: "INVALID_PAYMENT_ID", message: "Payment ID must be a valid UUID." } });
    return;
  }
  try {
    const payment = await getApplicationPayment(req.application!.id, parsedId.data);
    if (!payment) {
      res.status(404).json({ error: { code: "PAYMENT_NOT_FOUND", message: "Payment was not found." } });
      return;
    }
    res.status(200).json({ data: payment });
  } catch (error) {
    next(error);
  }
});
