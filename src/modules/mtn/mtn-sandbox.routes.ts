import { Router, Request, Response, NextFunction } from "express";
import { timingSafeEqual } from "node:crypto";
import { env } from "../../config/env";
import { logger } from "../../config/logger";
import { MtnApiError } from "../../providers/mtn/mtn.client";
import { sandboxPaymentSchema } from "../../providers/mtn/mtn.validation";
import { initiateSandboxPayment, SandboxPaymentSubmissionError, verifySandboxPayment } from "./mtn-sandbox.service";

export const mtnSandboxRouter = Router();

function requireSandboxAdmin(req: Request, res: Response, next: NextFunction): void {
  const configured = env.SPOTPAY_SANDBOX_API_KEY;
  const supplied = req.header("x-spotpay-api-key") ?? "";
  if (!configured) {
    res.status(503).json({ error: { code: "SANDBOX_API_DISABLED", message: "Sandbox API key is not configured." } });
    return;
  }
  const expectedBuffer = Buffer.from(configured);
  const suppliedBuffer = Buffer.from(supplied);
  if (expectedBuffer.length !== suppliedBuffer.length || !timingSafeEqual(expectedBuffer, suppliedBuffer)) {
    res.status(401).json({ error: { code: "UNAUTHORIZED", message: "Invalid API key." } });
    return;
  }
  next();
}

function sendProviderError(error: unknown, res: Response): void {
  if (error instanceof SandboxPaymentSubmissionError) {
    const providerStatus = error.originalError instanceof MtnApiError ? error.originalError.statusCode : undefined;
    logger.warn({ paymentId: error.paymentId, providerStatus }, "MTN sandbox submission outcome is uncertain");
    res.status(502).json({
      error: {
        code: "PAYMENT_SUBMISSION_UNCONFIRMED",
        message: "MTN submission could not be confirmed. Check this payment ID before attempting another payment.",
        paymentId: error.paymentId,
        status: "PENDING"
      }
    });
    return;
  }
  if (error instanceof MtnApiError) {
    logger.warn({ statusCode: error.statusCode }, "MTN sandbox API request failed");
    res.status(502).json({
      error: { code: "MTN_PROVIDER_ERROR", message: "MTN sandbox request could not be confirmed. Verify the payment reference before retrying.", providerStatus: error.statusCode }
    });
    return;
  }
  logger.error({ error }, "SpotPay sandbox payment operation failed");
  res.status(500).json({ error: { code: "INTERNAL_ERROR", message: "Unable to process sandbox payment." } });
}

mtnSandboxRouter.post("/request-to-pay", requireSandboxAdmin, async (req, res) => {
  const parsed = sandboxPaymentSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: { code: "VALIDATION_ERROR", details: parsed.error.flatten() } });
    return;
  }
  try {
    const payment = await initiateSandboxPayment(parsed.data);
    res.status(202).json({
      message: "Sandbox payment request accepted. Check the simulated payment outcome through the status endpoint.",
      data: payment
    });
  } catch (error) {
    sendProviderError(error, res);
  }
});

mtnSandboxRouter.get("/payments/:paymentId", requireSandboxAdmin, async (req, res) => {
  const rawId = req.params.paymentId;
  const paymentId = Array.isArray(rawId) ? rawId[0] : rawId;
  if (!paymentId) {
    res.status(400).json({ error: { code: "INVALID_PAYMENT_ID", message: "Payment ID is required." } });
    return;
  }
  try {
    const payment = await verifySandboxPayment(paymentId);
    if (!payment) {
      res.status(404).json({ error: { code: "PAYMENT_NOT_FOUND", message: "Payment was not found." } });
      return;
    }
    res.status(200).json({ data: payment });
  } catch (error) {
    sendProviderError(error, res);
  }
});

async function callbackHandler(req: Request, res: Response): Promise<void> {
  const rawId = req.params.paymentId;
  const referenceId = Array.isArray(rawId) ? rawId[0] : rawId;
  if (!referenceId) {
    res.sendStatus(400);
    return;
  }
  try {
    // MTN callbacks are treated only as a signal. The final status is fetched from MTN.
    const payment = await verifySandboxPayment(referenceId);
    if (!payment) {
      res.sendStatus(404);
      return;
    }
    res.sendStatus(200);
  } catch (error) {
    logger.error({ error, referenceId }, "MTN callback verification failed");
    res.sendStatus(503);
  }
}

mtnSandboxRouter.put("/callbacks/:paymentId", callbackHandler);
mtnSandboxRouter.post("/callbacks/:paymentId", callbackHandler);
