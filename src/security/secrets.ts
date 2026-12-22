import { timingSafeEqual } from "node:crypto";

export function isValidAdminSecret(supplied: string, configured?: string): boolean {
  if (!configured || supplied.length === 0) return false;
  const expected = Buffer.from(configured);
  const actual = Buffer.from(supplied);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}
