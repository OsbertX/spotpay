import { MtnSandboxAdapter } from "./mtn-sandbox.adapter";
import { PaymentProviderAdapter, ProviderCode } from "./payment-provider";

/**
 * Only production adapters belong in this registry. The MTN sandbox adapter is
 * intentionally exported separately and is never selected for GHS ledger payments.
 */
const productionAdapters = new Map<ProviderCode, PaymentProviderAdapter>();

export class ProviderNotConfiguredError extends Error {
  constructor(provider: ProviderCode) {
    super(`Payment provider ${provider} is not configured for live processing.`);
    this.name = "ProviderNotConfiguredError";
  }
}

export function registerProductionProvider(adapter: PaymentProviderAdapter): void {
  if (productionAdapters.has(adapter.code)) {
    throw new Error(`A production adapter is already registered for ${adapter.code}.`);
  }
  productionAdapters.set(adapter.code, adapter);
}

export function getProductionProvider(provider: ProviderCode): PaymentProviderAdapter {
  const adapter = productionAdapters.get(provider);
  if (!adapter) throw new ProviderNotConfiguredError(provider);
  return adapter;
}

export function clearProductionProvidersForTests(): void {
  productionAdapters.clear();
}

export function createMtnSandboxAdapter(): MtnSandboxAdapter {
  return new MtnSandboxAdapter();
}
