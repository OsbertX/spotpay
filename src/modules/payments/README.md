# Unified payment ledger

All routes are mounted under `/api/v1/payments` and require application authentication via `x-api-key`.

- `POST /`: create a payment intent. Requires an `Idempotency-Key` header. A repeated identical request returns the original intent; a different payload under the same key returns 409.
- `GET /`: list only the authenticated application's payments, with bounded limit/offset pagination and optional status filter.
- `GET /:paymentId`: retrieve a payment only if it belongs to the authenticated application.

The ledger stores integer minor units (for example, 1250 = GHS 12.50), normalized Ghana MSISDNs, provider choice, external reference, metadata and lifecycle status. Payment intent creation and its audit event are inserted in one PostgreSQL transaction.

Provider dispatch is deliberately not implemented by this API yet. Creating a PENDING intent does not call a provider and is not evidence of payment. MTN sandbox requests remain available through the separate sandbox-only route and use EUR according to MTN's sandbox environment.

## Payment lifecycle and webhooks

The internal `applyPaymentStatusUpdate` service accepts an already-authenticated provider or reconciliation result. It does not call a provider and must only be invoked after the caller has verified the provider response. It locks the payment row, enforces forward-only status transitions, updates the ledger, writes an audit event, and queues the corresponding webhook in one database transaction. Repeated identical status updates are idempotent; terminal states cannot be changed.

Lifecycle webhook events are `payment.processing`, `payment.succeeded`, `payment.failed`, `payment.expired`, and `payment.cancelled`. These are emitted only when the internal status-update service is invoked by a future verified provider adapter or reconciliation worker. No public provider callback/status-update endpoint is enabled yet.

Webhook delivery is queued in the same database transaction as the event. The worker signs the exact JSON body with HMAC-SHA256 and sends `x-spotpay-signature: sha256=<hex>` plus `x-spotpay-event-id`. It retries transient failures with exponential backoff (up to 12 attempts), marks permanent 4xx responses terminal (except 408/429), and uses HTTPS-only destinations with public IPv4 DNS validation and pinned resolution. A 2xx response marks delivery successful. Only `payment.intent.created` is generated automatically today because provider dispatch and verified status callbacks are not enabled.
