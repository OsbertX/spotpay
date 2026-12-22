import { createCipheriv, createDecipheriv, randomBytes, timingSafeEqual } from "node:crypto";

export function isValidAdminSecret(supplied: string, configured?: string): boolean {
  if (!configured || supplied.length === 0) return false;
  const expected = Buffer.from(configured);
  const actual = Buffer.from(supplied);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

function encryptionKey(value?: string): Buffer {
  if (!value || !/^[a-fA-F0-9]{64}$/.test(value)) {
    throw new Error("APP_ENCRYPTION_KEY must be a 64-character hexadecimal (32-byte) key.");
  }
  return Buffer.from(value, "hex");
}

export function encryptSecret(plaintext: string, keyHex?: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(keyHex), iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  return [iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), ciphertext.toString("base64url")].join(".");
}

export function decryptSecret(encrypted: string, keyHex?: string): string {
  const [ivPart, tagPart, ciphertextPart] = encrypted.split(".");
  if (!ivPart || !tagPart || !ciphertextPart) throw new Error("Encrypted secret has an invalid format.");
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey(keyHex), Buffer.from(ivPart, "base64url"));
  decipher.setAuthTag(Buffer.from(tagPart, "base64url"));
  return Buffer.concat([
    decipher.update(Buffer.from(ciphertextPart, "base64url")),
    decipher.final()
  ]).toString("utf8");
}

export function validateWebhookUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password && !url.port && url.hostname.length > 0;
  } catch {
    return false;
  }
}
