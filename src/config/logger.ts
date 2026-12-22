import pino from "pino";
import { env } from "./env";

export const logger = pino({
  level: env.LOG_LEVEL,
  redact: {
    paths: [
      "req.headers.authorization", "req.headers.cookie", "*.apiKey",
      "*.api_key", "*.access_token", "*.refresh_token", "*.pin", "*.password"
    ],
    censor: "[REDACTED]"
  }
});
