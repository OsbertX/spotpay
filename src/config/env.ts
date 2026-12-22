import dotenv from "dotenv";
import { z } from "zod";

dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(4000),
  LOG_LEVEL: z.string().default("info"),
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().min(1),
  APP_ENCRYPTION_KEY: z.string().optional(),
  INTERNAL_API_SECRET: z.string().optional(),
  MTN_COLLECTION_SUBSCRIPTION_KEY: z.string().optional(),
  MTN_API_USER: z.string().optional(),
  MTN_API_KEY: z.string().optional(),
  MTN_CALLBACK_URL: z.string().url().optional(),
  SPOTPAY_SANDBOX_API_KEY: z.string().min(24).optional()
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  console.error("Invalid environment configuration:", parsed.error.flatten().fieldErrors);
  throw new Error("SpotPay environment configuration is invalid");
}
export const env = parsed.data;
