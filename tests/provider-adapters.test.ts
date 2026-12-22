import { beforeEach, describe, expect, it, vi } from "vitest";
import { MtnSandboxAdapter } from "../src/providers/mtn-sandbox.adapter";
import { MtnClient } from "../src/providers/mtn/mtn.client";
import {
  clearProductionProvidersForTests,
  getProductionProvider,
  ProviderNotConfiguredError,
  registerProductionProvider
} from "../src/providers/provider-registry";
import { PaymentProviderAdapter } from "../src/providers/payment-provider";

describe("provider adapter boundary", () => {
  beforeEach(() => clearProductionProvidersForTests());

  it("does not expose sandbox as a production MTN adapter", () => {
    expect(() => getProductionProvider("MTN_MOMO")).toThrow(ProviderNotConfiguredError);
  });

  it("rejects duplicate production adapter registration", () => {
    const adapter: PaymentProviderAdapter = {
      code: "AT_MONEY",
      initiate: vi.fn(),
      getStatus: vi.fn()
    };
    registerProductionProvider(adapter);
    expect(() => registerProductionProvider(adapter)).toThrow(/already registered/);
  });

  it("blocks GHS ledger payments from MTN's EUR sandbox", async () => {
    const client = {
      requestToPay: vi.fn(),
      getRequestToPayStatus: vi.fn()
    } as unknown as Pick<MtnClient, "requestToPay" | "getRequestToPayStatus">;
    const adapter = new MtnSandboxAdapter(client);
    await expect(adapter.initiate({
      paymentId: "payment-1",
      externalReference: "order-1",
      phone: "233241234567",
      amountMinor: 1250,
      currency: "GHS"
    })).rejects.toThrow(/only supports EUR/);
    expect(client.requestToPay).not.toHaveBeenCalled();
  });

  it("normalizes sandbox status results", async () => {
    const client = {
      requestToPay: vi.fn().mockResolvedValue(undefined),
      getRequestToPayStatus: vi.fn().mockResolvedValue({
        status: "SUCCESSFUL",
        financialTransactionId: "mtn-tx-1"
      })
    } as unknown as Pick<MtnClient, "requestToPay" | "getRequestToPayStatus">;
    const adapter = new MtnSandboxAdapter(client);
    const result = await adapter.getStatus("mtn-ref-1");
    expect(result).toEqual({ status: "SUCCESSFUL", providerTransactionId: "mtn-tx-1" });
  });
});
