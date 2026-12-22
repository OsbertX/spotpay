import { app } from "./app";
import { env } from "./config/env";
import { logger } from "./config/logger";
import { runWebhookDeliveryCycle } from "./workers/webhook-delivery.worker";

const webhookWorker = setInterval(() => {
  void runWebhookDeliveryCycle();
}, 5_000);
void runWebhookDeliveryCycle();

const server = app.listen(env.PORT, () => {
  logger.info({ port: env.PORT, environment: env.NODE_ENV }, "SpotPay API started");
});

function shutdown(signal: string): void {
  logger.info({ signal }, "Shutting down SpotPay API");
  clearInterval(webhookWorker);
  server.close((error) => {
    if (error) {
      logger.error({ error }, "HTTP server shutdown failed");
      process.exit(1);
    }
    process.exit(0);
  });
}
process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
