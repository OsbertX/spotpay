import { describe, expect, it } from "vitest";
import { decryptSecret, encryptSecret, validateWebhookUrl } from "../src/security/secrets";

const key = "a".repeat(64);

describe("webhook secret encryption", () => {
  it("encrypts and decrypts a signing secret", () => {
    const secret = "whsec_example_signing_secret";
    const encrypted = encryptSecret(secret, key);
    expect(encrypted).not.toContain(secret);
    expect(decryptSecret(encrypted, key)).toBe(secret);
  });

  it("rejects tampered ciphertext and invalid keys", () => {
    const encrypted = encryptSecret("secret", key);
    const parts = encrypted.split(".");
    parts[2] = Buffer.from("tampered").toString("base64url");
    expect(() => decryptSecret(parts.join("."), key)).toThrow();
    expect(() => encryptSecret("secret", "bad")).toThrow();
  });
});

describe("webhook URL validation", () => {
  it("accepts HTTPS destinations on the default port", () => {
    expect(validateWebhookUrl("https://merchant.example/webhooks/spotpay")).toBe(true);
  });

  it("rejects insecure or credential-bearing destinations", () => {
    expect(validateWebhookUrl("http://merchant.example/webhook")).toBe(false);
    expect(validateWebhookUrl("https://user:pass@merchant.example/webhook")).toBe(false);
    expect(validateWebhookUrl("https://merchant.example:8443/webhook")).toBe(false);
    expect(validateWebhookUrl("not-a-url")).toBe(false);
  });
});
