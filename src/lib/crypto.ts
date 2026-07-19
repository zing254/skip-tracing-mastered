import {
  createHash,
  randomBytes,
  scryptSync,
  timingSafeEqual,
  createHmac,
} from "node:crypto";

/**
 * Password hashing with scrypt (memory-hard, no native deps required).
 * Stored format:  scrypt$<N>$<saltHex>$<hashHex>
 */

const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const KEY_LEN = 64;

export function hashPassword(plain: string): string {
  const salt = randomBytes(16);
  const key = scryptSync(plain, salt, KEY_LEN, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
  });
  return `scrypt$${SCRYPT_N}$${salt.toString("hex")}$${key.toString("hex")}`;
}

export function verifyPassword(plain: string, stored: string | null | undefined): boolean {
  if (!stored) return false;
  try {
    const [alg, nStr, saltHex, hashHex] = stored.split("$");
    if (alg !== "scrypt" || !saltHex || !hashHex) return false;
    const salt = Buffer.from(saltHex, "hex");
    const expected = Buffer.from(hashHex, "hex");
    const actual = scryptSync(plain, salt, expected.length, {
      N: Number(nStr ?? SCRYPT_N),
      r: SCRYPT_R,
      p: SCRYPT_P,
    });
    return timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

/** Generate a cryptographically-random opaque session token. */
export function generateSessionToken(): string {
  return randomBytes(48).toString("base64url");
}

/** Deterministic lookup key for the token (we never store the raw token). */
export function hashSessionToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** HMAC-SHA256 of a value against the app secret (used to sign the cookie). */
export function hmac(value: string): string {
  const secret =
    process.env.SESSION_SECRET ??
    "dev-only-insecure-secret-change-me";
  return createHmac("sha256", secret).update(value).digest("base64url");
}
