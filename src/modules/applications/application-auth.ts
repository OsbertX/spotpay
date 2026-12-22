import { createHash, timingSafeEqual } from "node:crypto";
import { Request, Response, NextFunction } from "express";
import { db } from "../../database/pool";

export type AuthenticatedApplication = {
  id: string;
  slug: string;
  name: string;
  webhook_url: string | null;
};

declare global {
  namespace Express {
    interface Request {
      application?: AuthenticatedApplication;
    }
  }
}

export async function requireApplication(req: Request, res: Response, next: NextFunction): Promise<void> {
  const apiKey = req.header("x-api-key") ?? "";
  if (!apiKey || apiKey.length > 160) {
    res.status(401).json({ error: { code: "UNAUTHORIZED", message: "A valid application API key is required." } });
    return;
  }

  try {
    const digest = createHash("sha256").update(apiKey).digest("hex");
    const result = await db.query<AuthenticatedApplication & { api_key_hash: string; is_active: boolean }>(
      `SELECT id, slug, name, webhook_url, api_key_hash, is_active
       FROM applications WHERE api_key_hash = $1 LIMIT 1`,
      [digest]
    );
    const application = result.rows[0];
    if (!application || !application.is_active) {
      res.status(401).json({ error: { code: "UNAUTHORIZED", message: "A valid application API key is required." } });
      return;
    }
    req.application = {
      id: application.id,
      slug: application.slug,
      name: application.name,
      webhook_url: application.webhook_url
    };
    next();
  } catch (error) {
    next(error);
  }
}

export function isValidAdminSecret(supplied: string, configured?: string): boolean {
  if (!configured || supplied.length === 0) return false;
  const expected = Buffer.from(configured);
  const actual = Buffer.from(supplied);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}
