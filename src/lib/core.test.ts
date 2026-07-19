import { describe, it, expect } from "vitest";
import { hashPassword, verifyPassword, generateSessionToken, hashSessionToken } from "./crypto";
import { normalizePhone, formatPhone, maskEmail } from "./format";
import { rateLimit } from "./rate-limit";

describe("crypto", () => {
  it("hashes and verifies passwords (scrypt)", () => {
    const hash = hashPassword("hunter2-password");
    expect(hash.startsWith("scrypt$")).toBe(true);
    expect(verifyPassword("hunter2-password", hash)).toBe(true);
    expect(verifyPassword("wrong", hash)).toBe(false);
  });

  it("produces unique salts", () => {
    expect(hashPassword("same")).not.toBe(hashPassword("same"));
  });

  it("session tokens are opaque, random, and hash consistently", () => {
    const t1 = generateSessionToken();
    const t2 = generateSessionToken();
    expect(t1).not.toBe(t2);
    expect(t1.length).toBeGreaterThan(40);
    expect(hashSessionToken(t1)).toBe(hashSessionToken(t1));
    expect(hashSessionToken(t1)).not.toBe(t1);
  });
});

describe("phone formatting", () => {
  it("normalizes US numbers to +1 format", () => {
    expect(normalizePhone("(214) 555-1234")).toBe("+12145551234");
    expect(normalizePhone("1-214-555-1234")).toBe("+12145551234");
    expect(normalizePhone("2145551234")).toBe("+12145551234");
    expect(normalizePhone("123")).toBeNull();
    expect(normalizePhone(null)).toBeNull();
  });

  it("formats for display", () => {
    expect(formatPhone("+12145550183")).toBe("(214) 555-0183");
    expect(formatPhone("2145550183")).toBe("(214) 555-0183");
  });

  it("masks emails", () => {
    expect(maskEmail("jsmith@example.com")).toBe("js****@example.com");
  });
});

describe("rate limiter", () => {
  it("allows up to the limit then blocks", () => {
    const key = `test:${Math.random()}`;
    expect(rateLimit(key, 2, 60_000).ok).toBe(true);
    expect(rateLimit(key, 2, 60_000).ok).toBe(true);
    const blocked = rateLimit(key, 2, 60_000);
    expect(blocked.ok).toBe(false);
    expect(blocked.retryAfterSec).toBeGreaterThan(0);
  });

  it("tracks separate keys independently", () => {
    const a = `t:${Math.random()}`;
    const b = `t:${Math.random()}`;
    rateLimit(a, 1, 60_000);
    expect(rateLimit(a, 1, 60_000).ok).toBe(false);
    expect(rateLimit(b, 1, 60_000).ok).toBe(true);
  });
});
