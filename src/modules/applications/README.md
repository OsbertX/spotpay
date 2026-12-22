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

The response contains a generated `sp_live_` API key. Store it securely immediately; SpotPay stores only its SHA-256 digest and never returns the key again.

## Authenticate an application

Send the key in the `x-api-key` header:

```http
GET /api/v1/applications/me
x-api-key: <application-api-key>
```

The endpoint returns the authenticated application's public identity and configured webhook URL. Unknown and inactive keys receive the same 401 response.

Do not put either secret in source control, frontend bundles, URLs, or logs. Use HTTPS in production. This is the application identity foundation. Tenant-scoped payment intent creation and retrieval are now available under `/api/v1/payments`; provider dispatch, webhook signing/delivery, key rotation and reconciliation remain follow-on milestones.
