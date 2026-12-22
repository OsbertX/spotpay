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
- CI workflow for typecheck, build and unit tests.
- No production payment requests are enabled by this milestone.

## Multi-application identity

SpotPay can register independent client applications and issue a unique API key to each one. This is the identity layer for products such as SpotlessRent and Spotless Data.

Set `INTERNAL_API_SECRET` in the private server-side `.env` file (generate it with `openssl rand -hex 32`). Application registration is admin-only:

```bash
curl -X POST http://localhost:4000/api/v1/applications \
  -H "Content-Type: application/json" \
  -H "x-internal-api-secret: YOUR_INTERNAL_API_SECRET" \
  -d '{"slug":"spotless-rent","name":"SpotlessRent","webhookUrl":"https://your-app.example.com/api/spotpay/webhook"}'
```

The response returns an application API key once. Save it in the client application's server-side secret store. SpotPay stores only its SHA-256 digest. Authenticate with `x-api-key`:

```bash
curl http://localhost:4000/api/v1/applications/me \
  -H "x-api-key: YOUR_APPLICATION_API_KEY"
```

Rotate an application's API key with the admin-only endpoint below. Rotation invalidates the previous key immediately; the replacement is returned once and must be stored securely. Never expose these keys in browser code or mobile app bundles.

```bash
curl -X POST http://localhost:4000/api/v1/applications/APPLICATION_UUID/rotate-key \
  -H "x-internal-api-secret: YOUR_INTERNAL_API_SECRET"
```

See [application authentication details](src/modules/applications/README.md). Configure `APP_ENCRYPTION_KEY` with `openssl rand -hex 32` before registering webhook-enabled applications. SpotPay returns the webhook signing secret once at registration. Intent webhook events are queued transactionally and delivered with HMAC-SHA256 signatures and automatic retries. See [payment API implementation](src/modules/payments/README.md). Production provider adapters remain a separate milestone.

## Unified payment ledger API

Every request below requires the application's `x-api-key`. Payment creation also requires an `Idempotency-Key` header (8–160 characters).

### Create a payment intent

`POST /api/v1/payments`

```bash
curl -X POST http://localhost:4000/api/v1/payments \
  -H "Content-Type: application/json" \
  -H "x-api-key: YOUR_APPLICATION_API_KEY" \
  -H "Idempotency-Key: spotless-rent-order-1001" \
  -d '{
    "provider": "MTN_MOMO",
    "phone": "0241234567",
    "amountMinor": 1250,
    "currency": "GHS",
    "externalReference": "ORDER-1001",
    "description": "Booking deposit"
  }'
```

Amounts use the smallest currency unit: `amountMinor: 1250` means GHS 12.50. Only GHS is accepted by this ledger API. A repeated idempotency key with the same request returns the original record; reusing the key with a different request returns HTTP 409. External references are unique per application.

**Important:** this endpoint currently records a tenant-owned payment intent in PostgreSQL. It does not yet submit a charge to MTN, Telecel or AT Money. The response includes `providerDispatch: "NOT_ENABLED"`; do not treat a PENDING record as a payment request sent to a provider or as proof of payment.

### List payments

`GET /api/v1/payments?limit=25&offset=0&status=PENDING`

Supported statuses: `PENDING`, `PROCESSING`, `SUCCESSFUL`, `FAILED`, `EXPIRED`, `CANCELLED`. Pagination limit is 1–100.

### Retrieve a payment

`GET /api/v1/payments/{paymentId}`

All list and retrieve queries are scoped to the authenticated application. A payment belonging to another application is returned as not found.

The payment-intent and idempotency migration is applied automatically by the existing migration runner. See [payment API implementation](src/modules/payments/README.md).

## MTN sandbox facts

SpotPay uses the official MTN sandbox host `https://sandbox.momodeveloper.mtn.com`, target environment `sandbox`, and sandbox currency `EUR`. Do not send GHS amounts to the sandbox. Sandbox outcomes use MTN's predefined test scenarios; they are not real customer charges.

Subscribe to the Collections product in the MTN MoMo Developer Portal and obtain its primary subscription key. Set `MTN_COLLECTION_SUBSCRIPTION_KEY`, then build and provision a sandbox API user and API key:

```bash
npm run build
npm run mtn:sandbox:provision
```

For a local development checkout before building, use `npm run mtn:sandbox:provision:dev`. On the VPS, the compiled provisioning command can also be run with `docker compose --profile vps run --rm api node dist/scripts/provision-mtn-sandbox.js`.

If callback testing is required, set `MTN_PROVIDER_CALLBACK_HOST` to the public hostname (without scheme or path) and `MTN_CALLBACK_URL` to the HTTPS callback base URL before provisioning. The callback URL host must match the registered provider callback host. The generated API user and API key are printed once; store them in your private server environment and never commit them.

## Local development

1. Install Node.js 20 or newer and Docker.
2. Copy `.env.example` to `.env`.
3. Set `SPOTPAY_SANDBOX_API_KEY` to a random secret of at least 24 characters.
4. Start dependencies: `docker compose up -d`.
5. Install packages: `npm install`.
6. Apply migrations: `npm run db:migrate:dev`.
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

Example:

```bash
curl -X POST http://localhost:4000/api/v1/mtn/sandbox/request-to-pay \
  -H "Content-Type: application/json" \
  -H "x-spotpay-api-key: YOUR_SANDBOX_API_KEY" \
  -d '{"phone":"0241234567","amount":10,"externalId":"SPOTPAY-TEST-0001"}'
```

### Verify status

`GET /api/v1/mtn/sandbox/payments/{paymentId}`

SpotPay fetches the current status from MTN before returning it. Do not fulfil an order based only on the initial 202 response or an unverified callback.

### Callback

MTN callback listener:

`PUT /api/v1/mtn/sandbox/callbacks/{paymentId}`

The callback is only a signal. SpotPay independently queries MTN to establish the final payment status. MTN documents callbacks as one-shot delivery, so status polling/reconciliation remains necessary.

For sandbox callback tests, use a publicly reachable HTTPS URL and register its hostname as the provider callback host when provisioning the API user. The callback URL must use the same hostname.

## VPS deployment outline

1. Provision an Ubuntu LTS VPS and install Docker Engine plus the Docker Compose plugin.
2. Clone this repository on the VPS and create a private `.env` file from `.env.example`.
3. Set POSTGRES_PASSWORD to a long random hexadecimal value (for example, generate one with openssl rand -hex 32) and use the same value in DATABASE_URL. Generate long random API secrets. Set the MTN sandbox credentials only in this server-side file.
4. Start the database and cache: `docker compose up -d postgres redis`.
5. Start the API profile: `docker compose --profile vps up --build -d api`. The container applies migrations before starting the HTTP server.
6. Put Nginx or Caddy in front of `127.0.0.1:4000` and configure TLS. Use the resulting HTTPS callback URL in MTN sandbox settings.

PostgreSQL, Redis and the API bind to loopback only; do not expose their ports publicly. Configure firewall rules, backups, log rotation, uptime monitoring and automated security updates. Use a stable HTTPS callback hostname for MTN.

## Security

Never commit API keys, merchant credentials, webhook secrets, access tokens, private keys or customer payment data. Keep sandbox and production credentials separate. Production activation requires MTN onboarding and a separate review of production credentials, limits, fees and callback configuration.

## Direct-to-main workflow

Implementation commits are made directly to `main`. No feature branches or pull requests are used for this project.
