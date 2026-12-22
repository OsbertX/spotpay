# Provider integration boundary

SpotPay uses a normalized `PaymentProviderAdapter` contract so each payment rail can implement initiation and status lookup without leaking provider-specific response formats into the payment ledger.

- `payment-provider.ts` defines the normalized request, submission and status result.
- `provider-registry.ts` only resolves explicitly registered production adapters. No live production adapter is currently registered, so unified GHS payments remain safely undispatched.
- `mtn-sandbox.adapter.ts` wraps the existing MTN Developer Portal sandbox client for isolated sandbox use. The sandbox accepts EUR, so the adapter rejects GHS requests before making any network call.

Do not register the sandbox adapter as `MTN_MOMO`. A live MTN MoMo adapter requires market-specific production host/target environment, Collections product credentials, callback configuration, and provider onboarding confirmation. Those details must be supplied from the merchant's approved MTN account; they are intentionally not guessed or committed.

Adapter callers must persist the provider reference before relying on a result. Network timeouts are uncertain outcomes, not proof of failure; reconcile by querying the same provider reference before retrying a charge.
