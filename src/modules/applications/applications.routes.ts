import { Router } from "express";
import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import { env } from "../../config/env";
import { db } from "../../database/pool";
import { requireApplication } from "./application-auth";
import { encryptSecret, isValidAdminSecret, validateWebhookUrl } from "../../security/secrets";

export const applicationsRouter = Router();

const createApplicationSchema = z.object({
  slug: z.string().trim().min(3).max(64).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Use lowercase letters, numbers and hyphens."),
  name: z.string().trim().min(2).max(120),
  webhookUrl: z.string().url().refine(validateWebhookUrl, "Webhook URL must use HTTPS on the default port.").optional()
});

applicationsRouter.post("/", async (req, res, next) => {
  if (!isValidAdminSecret(req.header("x-internal-api-secret") ?? "", env.INTERNAL_API_SECRET)) {
    res.status(env.INTERNAL_API_SECRET ? 401 : 503).json({
      error: { code: env.INTERNAL_API_SECRET ? "UNAUTHORIZED" : "ADMIN_REGISTRATION_DISABLED",
        message: env.INTERNAL_API_SECRET ? "Invalid internal API secret." : "Application registration is not configured." }
    });
    return;
  }

  const parsed = createApplicationSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: { code: "VALIDATION_ERROR", details: parsed.error.flatten() } });
    return;
  }
  if (parsed.data.webhookUrl && !env.APP_ENCRYPTION_KEY) {
    res.status(503).json({
      error: { code: "WEBHOOK_ENCRYPTION_NOT_CONFIGURED", message: "Configure APP_ENCRYPTION_KEY before registering a webhook URL." }
    });
    return;
  }

  const apiKey = `sp_live_${randomBytes(32).toString("hex")}`;
  const webhookSecret = parsed.data.webhookUrl ? `whsec_${randomBytes(32).toString("hex")}` : null;
  const webhookSecretEncrypted = webhookSecret ? encryptSecret(webhookSecret, env.APP_ENCRYPTION_KEY) : null;
  const apiKeyHash = createHash("sha256").update(apiKey).digest("hex");
  try {
    const result = await db.query(
      `INSERT INTO applications (slug, name, api_key_hash, webhook_url, webhook_secret_encrypted)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, slug, name, webhook_url, is_active, created_at`,
      [parsed.data.slug, parsed.data.name, apiKeyHash, parsed.data.webhookUrl ?? null, webhookSecretEncrypted]
    );
    res.status(201).json({
      message: "Application registered. Store the API key and webhook signing secret securely; they will not be shown again.",
      data: { ...result.rows[0], apiKey, webhookSigningSecret: webhookSecret }
    });
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === "23505") {
      res.status(409).json({ error: { code: "APPLICATION_SLUG_EXISTS", message: "An application with this slug already exists." } });
      return;
    }
    next(error);
  }
});

applicationsRouter.post("/:applicationId/rotate-key", async (req, res, next) => {
  if (!isValidAdminSecret(req.header("x-internal-api-secret") ?? "", env.INTERNAL_API_SECRET)) {
    res.status(env.INTERNAL_API_SECRET ? 401 : 503).json({
      error: { code: env.INTERNAL_API_SECRET ? "UNAUTHORIZED" : "ADMIN_REGISTRATION_DISABLED",
        message: env.INTERNAL_API_SECRET ? "Invalid internal API secret." : "Application key rotation is not configured." }
    });
    return;
  }

  const parsedId = z.uuid().safeParse(req.params.applicationId);
  if (!parsedId.success) {
    res.status(400).json({ error: { code: "INVALID_APPLICATION_ID", message: "Application ID must be a valid UUID." } });
    return;
  }

  const apiKey = `sp_live_${randomBytes(32).toString("hex")}`;
  const apiKeyHash = createHash("sha256").update(apiKey).digest("hex");
  try {
    const result = await db.query(
      `UPDATE applications SET api_key_hash = $2, updated_at = NOW()
       WHERE id = $1 AND is_active = TRUE
       RETURNING id, slug, name, webhook_url, updated_at`,
      [parsedId.data, apiKeyHash]
    );
    if (!result.rowCount) {
      res.status(404).json({ error: { code: "APPLICATION_NOT_FOUND", message: "Active application was not found." } });
      return;
    }
    res.status(200).json({
      message: "Application API key rotated. The previous key is now invalid; store this key securely because it will not be shown again.",
      data: { ...result.rows[0], apiKey }
    });
  } catch (error) {
    next(error);
  }
});

applicationsRouter.get("/me", requireApplication, (req, res) => {
  const application = req.application!;
  res.status(200).json({ data: {
    id: application.id,
    slug: application.slug,
    name: application.name,
    webhookUrl: application.webhook_url
  } });
});
