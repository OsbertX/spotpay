# SpotPay

Centralized payment infrastructure for multiple web applications, starting with direct Ghana Mobile Money integrations.

## Current implementation

- Node.js 20+ / TypeScript / Express API.
- PostgreSQL transaction ledger and SQL migrations.
- Docker Compose for local PostgreSQL and Redis.
- MTN MoMo sandbox API-user provisioning.
- MTN Collections OAuth token management.
- MTN sandbox Request-to-Pay and status verification.
- Protected sandbox endpoints and callback verification.
- No production payment requests are enabled by this milestone.

## MTN sandbox facts

SpotPay uses the official MTN sandbox host `https://sandbox.momodeveloper.mtn.com`, target environment `sandbox`, and sandbox currency `EUR`. Do not send GHS amounts to the sandbox. Sandbox outcomes use MTN's predefined test scenarios; they are not real customer charges.

Subscribe to the Collections product in the MTN MoMo Developer Portal and obtain its primary subscription key. Provision a sandbox API user and API key with:

```bash
npm run mtn:sandbox:provision
```

Set `MTN_COLLECTION_SUBSCRIPTION_KEY` first. If callback testing is required, set `MTN_PROVIDER_CALLBACK_HOST` to the public callback hostname registered for the API user. Store the printed API user and API key in your private server environment; never commit them.

## Local development

1. Install Node.js 20 or newer and Docker.
2. Copy `.env.example` to `.env`.
3. Set `SPOTPAY_SANDBOX_API_KEY` to a random secret of at least 24 characters.
4. Start dependencies: `docker compose up -d`.
5. Install packages: `npm install`.
6. Apply migrations: `npm run db:migrate`.
7. Start API: `npm run dev`.

Health check: `GET http://localhost:4000/health`.

## Sandbox API

All sandbox payment endpoints require the `x-spotpay-api-key` header.

### Initiate Request-to-Pay

`POST /api/v1/mtn/sandbox/request-to-pay`

```json
{
  "phone": "0241234567",
  "amount": 10,
  "externalId": "SPOTPAY-TEST-0001",
  "payerMessage": "SpotPay sandbox test",
  "payeeNote": "Sandbox test"
}
```

The amount is interpreted as EUR in the MTN sandbox. A successful API submission returns HTTP 202 and a SpotPay payment ID. HTTP 202 means accepted for processing, not paid.

### Verify status

`GET /api/v1/mtn/sandbox/payments/{paymentId}`

SpotPay fetches the current status from MTN before returning it. Do not fulfil an order based only on the initial 202 response or an unverified callback.

### Callback

MTN callback listener:

`PUT /api/v1/mtn/sandbox/callbacks/{paymentId}`

The callback is only a signal. SpotPay independently queries MTN to establish the final payment status. MTN documents callbacks as one-shot delivery, so status polling/reconciliation remains necessary.

For sandbox callback tests, use a publicly reachable HTTPS URL and register its hostname as the provider callback host when provisioning the API user. The callback URL must use the same hostname.

## VPS deployment outline

- Use Ubuntu LTS, Docker Engine and Docker Compose.
- Put the API behind Nginx or Caddy with TLS.
- Keep PostgreSQL and Redis private; do not expose their ports publicly.
- Store secrets in server environment files with restricted permissions or a secret manager.
- Configure firewall rules, backups, log rotation, uptime monitoring and automated security updates.
- Use a stable HTTPS callback hostname for MTN.

## Security

Never commit API keys, merchant credentials, webhook secrets, access tokens, private keys or customer payment data. Keep sandbox and production credentials separate. Production activation requires MTN onboarding and a separate review of production credentials, limits, fees and callback configuration.

## Direct-to-main workflow

Implementation commits are made directly to `main`. No feature branches or pull requests are used for this project.
