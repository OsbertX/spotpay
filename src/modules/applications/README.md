# Application registration and authentication

SpotPay supports separate client applications (for example, SpotlessRent and Spotless Data) using the existing `applications` table.

## Register an application

Set a strong `INTERNAL_API_SECRET` in the private server environment. Then call the admin-only endpoint:

```http
POST /api/v1/applications
Content-Type: application/json
x-internal-api-secret: <internal-secret>

{
  "slug": "spotless-rent",
  "name": "SpotlessRent",
  "webhookUrl": "https://your-app.example.com/api/spotpay/webhook"
}
```

The response contains a generated `sp_live_` API key. Store it securely immediately; SpotPay stores only its SHA-256 digest and never returns the key again. If a webhook URL is supplied, `APP_ENCRYPTION_KEY` must be configured as 64 hexadecimal characters (generate with `openssl rand -hex 32`). The registration response also returns a `whsec_` signing secret once; store it securely.

## Authenticate an application

Send the key in the `x-api-key` header:

```http
GET /api/v1/applications/me
x-api-key: <application-api-key>
```

The endpoint returns the authenticated application's public identity and configured webhook URL. Unknown and inactive keys receive the same 401 response.

Do not put either secret in source control, frontend bundles, URLs, or logs. Use HTTPS in production. This is the application identity foundation. Tenant-scoped payment intent creation and retrieval are now available under `/api/v1/payments`; provider dispatch and provider reconciliation remain follow-on milestones. Webhook deliveries are queued transactionally, signed with HMAC-SHA256, and retried automatically.


## API key rotation

An administrator can rotate an active application's API key:

`POST /api/v1/applications/:applicationId/rotate-key`

Supply the internal admin secret in `x-internal-api-secret`. The response contains the replacement `sp_live_...` key once. SpotPay stores only its SHA-256 digest. The previous key becomes invalid as soon as the update commits, so update the consuming application's secret store promptly. Do not call this endpoint from a public browser or expose the internal admin secret to a client.
