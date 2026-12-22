import { describe, expect, it } from "vitest";
import { isValidAdminSecret } from "../src/modules/applications/application-auth";

describe("isValidAdminSecret", () => {
  it("accepts an exact configured secret", () => {
    expect(isValidAdminSecret("a-long-secret-value", "a-long-secret-value")).toBe(true);
  });

  it("rejects missing or incorrect secrets", () => {
    expect(isValidAdminSecret("", "a-long-secret-value")).toBe(false);
    expect(isValidAdminSecret("wrong-secret", "a-long-secret-value")).toBe(false);
    expect(isValidAdminSecret("anything", undefined)).toBe(false);
  });
});
