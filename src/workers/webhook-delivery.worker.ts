import { createHmac } from "node:crypto";
import { lookup } from "node:dns/promises";
import https from "node:https";
import { URL } from "node:url";
import { env } from "../config/env";
import { db } from "../database/pool";
import { decryptSecret } from "../security/secrets";
import { logger } from "../config/logger";

const MAX_ATTEMPTS = 12;
const MAX_RESPONSE_BYTES = 16_384;

function isPublicIpv4(address: string): boolean {
  const parts = address.split(".").map(Number);
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return false;
  const a = parts[0] ?? -1;
  const b = parts[1] ?? -1;
  const c = parts[2] ?? -1;
  return !(a === 0 || a === 10 || a === 127 || a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) || (a === 192 && (b === 168 || b === 0 || (b === 88 && c === 99))) ||
    (a === 198 && (b === 18 || b === 19 || b === 51)) || (a === 203 && b === 0 && c === 113));
}

async function postWebhook(destination: string, body: string, secret: string, eventId: string): Promise<number> {
  const url = new URL(destination);
  if (url.protocol !== "https:" || url.username || url.password || url.port) {
    throw new Error("Webhook destination must use HTTPS on the default port.");
  }
  const records = await lookup(url.hostname, { all: true, verbatim: true });
  if (!records.length || records.some((record) => record.family !== 4 || !isPublicIpv4(record.address))) {
    throw new Error("Webhook hostname resolved to a non-public or unsupported address.");
  }
  const address = records[0]!.address;
  const signature = createHmac("sha256", secret).update(body).digest("hex");
  return new Promise((resolve, reject) => {
    const request = https.request({
      protocol: "https:", hostname: url.hostname, port: 443,
      path: url.pathname + url.search, method: "POST",
      servername: url.hostname, timeout: 10_000,
      lookup: (_hostname, _options, callback) => callback(null, address, 4),
      headers: {
        "content-type": "application/json",
        "content-length": Buffer.byteLength(body),
        "x-spotpay-event-id": eventId,
        "x-spotpay-signature": `sha256=${signature}`,
        "user-agent": "SpotPay-Webhooks/1.0"
      }
    }, (response) => {
      let received = 0;
      response.on("data", (chunk: Buffer) => {
        received += chunk.length;
        if (received > MAX_RESPONSE_BYTES) request.destroy(new Error("Webhook response too large."));
      });
      response.on("end", () => resolve(response.statusCode ?? 0));
    });
    request.on("timeout", () => request.destroy(new Error("Webhook request timed out.")));
    request.on("error", reject);
    request.end(body);
  });
}

async function claimDelivery() {
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    const result = await client.query(
      `SELECT d.id, d.destination_url, d.payload, d.attempt_count, a.webhook_secret_encrypted
       FROM webhook_deliveries d
       JOIN applications a ON a.id = d.application_id
       WHERE d.delivered_at IS NULL AND d.terminal_at IS NULL
         AND d.next_attempt_at <= NOW()
         AND (d.lease_until IS NULL OR d.lease_until < NOW())
       ORDER BY d.created_at
       FOR UPDATE OF d SKIP LOCKED LIMIT 1`
    );
    if (!result.rowCount) { await client.query("COMMIT"); return null; }
    const row = result.rows[0];
    const attempt = row.attempt_count + 1;
    await client.query(
      "UPDATE webhook_deliveries SET attempt_count = $2, lease_until = NOW() + INTERVAL '45 seconds' WHERE id = $1",
      [row.id, attempt]
    );
    await client.query("COMMIT");
    return { ...row, attempt, secretEncrypted: row.webhook_secret_encrypted as string | null };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function processDelivery(): Promise<boolean> {
  const delivery = await claimDelivery();
  if (!delivery) return false;
  let status: number | null = null;
  let failure: string | null = null;
  try {
    if (!delivery.secretEncrypted) throw new Error("Application webhook signing secret is not configured.");
    const secret = decryptSecret(delivery.secretEncrypted, env.APP_ENCRYPTION_KEY);
    status = await postWebhook(delivery.destination_url, JSON.stringify(delivery.payload), secret, delivery.id);
  } catch (error) {
    failure = error instanceof Error ? error.message.slice(0, 1000) : "Unknown webhook delivery error.";
  }
  const succeeded = status !== null && status >= 200 && status < 300;
  const permanent = status !== null && status >= 400 && status < 500 && status !== 408 && status !== 429;
  const terminal = succeeded || permanent || delivery.attempt >= MAX_ATTEMPTS;
  const delaySeconds = Math.min(21_600, 60 * (2 ** Math.min(delivery.attempt - 1, 8)));
  await db.query(
    `UPDATE webhook_deliveries
     SET delivered_at = CASE WHEN $2 THEN NOW() ELSE delivered_at END,
         terminal_at = CASE WHEN $3 THEN NOW() ELSE terminal_at END,
         last_http_status = $4, last_error = $5,
         next_attempt_at = CASE WHEN $2 OR $3 THEN next_attempt_at
                                ELSE NOW() + ($6 * INTERVAL '1 second') END,
         lease_until = NULL
     WHERE id = $1`,
    [delivery.id, succeeded, terminal && !succeeded, status, failure, delaySeconds]
  );
  if (!succeeded) logger.warn({ deliveryId: delivery.id, status, attempt: delivery.attempt, terminal }, "Webhook delivery attempt failed");
  return true;
}

let running = false;
export async function runWebhookDeliveryCycle(): Promise<void> {
  if (running) return;
  running = true;
  try {
    for (let count = 0; count < 20; count += 1) {
      if (!(await processDelivery())) break;
    }
  } catch (error) {
    logger.error({ error }, "Webhook delivery worker cycle failed");
  } finally {
    running = false;
  }
}
