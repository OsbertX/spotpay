import express from "express";
import cors from "cors";
import helmet from "helmet";
import pinoHttp from "pino-http";
import { logger } from "./config/logger";
import { mtnSandboxRouter } from "./modules/mtn/mtn-sandbox.routes";
import { applicationsRouter } from "./modules/applications/applications.routes";
import { paymentsRouter } from "./modules/payments/payments.routes";

export const app = express();
app.disable("x-powered-by");
app.use(helmet());
app.use(cors());
app.use(express.json({ limit: "32kb" }));
app.use(pinoHttp({ logger }));

app.get("/health", (_req, res) => {
  res.status(200).json({
    service: "spotpay",
    status: "ok",
    timestamp: new Date().toISOString()
  });
});

app.use("/api/v1/applications", applicationsRouter);
app.use("/api/v1/payments", paymentsRouter);
app.use("/api/v1/mtn/sandbox", mtnSandboxRouter);

app.use((_req, res) => {
  res.status(404).json({
    error: { code: "NOT_FOUND", message: "The requested endpoint does not exist." }
  });
});
