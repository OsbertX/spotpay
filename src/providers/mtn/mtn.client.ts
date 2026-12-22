import { randomUUID } from "node:crypto";
import { env } from "../../config/env";

const BASE_URL = "https://sandbox.momodeveloper.mtn.com";
const TARGET_ENVIRONMENT = "sandbox";

type TokenResponse = { access_token: string; expires_in?: number; token_type?: string };
export type MtnPaymentStatus = {
  status: "PENDING" | "SUCCESSFUL" | "FAILED";
  financialTransactionId?: string;
  externalId?: string;
  reason?: string;
  payer?: { partyIdType?: string; partyId?: string };
  amount?: string;
  currency?: string;
};

export class MtnApiError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number,
    public readonly responseBody: unknown
  ) {
    super(message);
    this.name = "MtnApiError";
  }
}

export class MtnClient {
  private accessToken: string | null = null;
  private tokenExpiresAt = 0;

  private get subscriptionKey(): string {
    const key = env.MTN_COLLECTION_SUBSCRIPTION_KEY;
    if (!key) throw new Error("MTN_COLLECTION_SUBSCRIPTION_KEY is not configured");
    return key;
  }

  private async call<T>(
    path: string,
    options: RequestInit,
    authenticated = true
  ): Promise<{ data: T; response: Response }> {
    const headers = new Headers(options.headers);
    headers.set("Ocp-Apim-Subscription-Key", this.subscriptionKey);
    if (authenticated) {
      headers.set("Authorization", `Bearer ${await this.getAccessToken()}`);
    }

    const response = await fetch(`${BASE_URL}${path}`, {
      ...options,
      headers,
      signal: AbortSignal.timeout(15_000)
    });
    const raw = await response.text();
    let data: unknown = {};
    if (raw) {
      try { data = JSON.parse(raw); } catch { data = { message: raw }; }
    }
    if (!response.ok) {
      throw new MtnApiError(
        `MTN MoMo API returned HTTP ${response.status}`,
        response.status,
        data
      );
    }
    return { data: data as T, response };
  }

  async getAccessToken(): Promise<string> {
    if (this.accessToken && Date.now() < this.tokenExpiresAt) return this.accessToken;

    const apiUser = env.MTN_API_USER;
    const apiKey = env.MTN_API_KEY;
    if (!apiUser || !apiKey) {
      throw new Error("MTN_API_USER and MTN_API_KEY must be configured");
    }

    const credentials = Buffer.from(`${apiUser}:${apiKey}`).toString("base64");
    const response = await fetch(`${BASE_URL}/collection/token/`, {
      method: "POST",
      headers: {
        Authorization: `Basic ${credentials}`,
        "Ocp-Apim-Subscription-Key": this.subscriptionKey
      },
      signal: AbortSignal.timeout(15_000)
    });
    const raw = await response.text();
    let data: TokenResponse;
    try { data = JSON.parse(raw) as TokenResponse; }
    catch { throw new Error(`MTN token endpoint returned invalid JSON (HTTP ${response.status})`); }
    if (!response.ok || !data.access_token) {
      throw new MtnApiError("Unable to obtain MTN sandbox access token", response.status, data);
    }

    this.accessToken = data.access_token;
    const lifetimeSeconds = Math.max(60, (data.expires_in ?? 3600) - 60);
    this.tokenExpiresAt = Date.now() + lifetimeSeconds * 1000;
    return this.accessToken;
  }

  async provisionApiUser(providerCallbackHost?: string): Promise<{ apiUserId: string; apiKey: string }> {
    const apiUserId = randomUUID();
    const body = providerCallbackHost ? { providerCallbackHost } : {};
    await this.call(
      "/v1_0/apiuser",
      {
        method: "POST",
        headers: {
          "X-Reference-Id": apiUserId,
          "Content-Type": "application/json",
          "X-Target-Environment": TARGET_ENVIRONMENT
        },
        body: JSON.stringify(body)
      },
      false
    );

    const result = await this.call<{ apiKey: string }>(
      `/v1_0/apiuser/${apiUserId}/apikey`,
      {
        method: "POST",
        headers: { "X-Target-Environment": TARGET_ENVIRONMENT }
      },
      false
    );
    if (!result.data.apiKey) throw new Error("MTN provisioning response did not contain apiKey");
    return { apiUserId, apiKey: result.data.apiKey };
  }

  async requestToPay(input: {
    referenceId: string;
    externalId: string;
    msisdn: string;
    amount: string;
    payerMessage: string;
    payeeNote: string;
  }): Promise<void> {
    const callbackUrl = env.MTN_CALLBACK_URL;
    const headers: Record<string, string> = {
      "X-Reference-Id": input.referenceId,
      "X-Target-Environment": TARGET_ENVIRONMENT,
      "Content-Type": "application/json"
    };
    if (callbackUrl) headers["X-Callback-Url"] = callbackUrl;

    await this.call(
      "/collection/v1_0/requesttopay",
      {
        method: "POST",
        headers,
        body: JSON.stringify({
          amount: input.amount,
          currency: "EUR",
          externalId: input.externalId,
          payer: { partyIdType: "MSISDN", partyId: input.msisdn },
          payerMessage: input.payerMessage.slice(0, 160),
          payeeNote: input.payeeNote.slice(0, 160)
        })
      }
    );
  }

  async getRequestToPayStatus(referenceId: string): Promise<MtnPaymentStatus> {
    const result = await this.call<MtnPaymentStatus>(
      `/collection/v1_0/requesttopay/${encodeURIComponent(referenceId)}`,
      {
        method: "GET",
        headers: { "X-Target-Environment": TARGET_ENVIRONMENT }
      }
    );
    return result.data;
  }
}

export const mtnClient = new MtnClient();
