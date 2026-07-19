/**
 * Shared, client-safe formatting & PII-masking utilities.
 */

/** Normalise any US phone-ish string to E164-ish "+1XXXXXXXXXX"; null if invalid. */
export function normalizePhone(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const digits = raw.replace(/\D/g, "");
  const nat = digits.length === 11 && digits.startsWith("1") ? digits.slice(1) : digits;
  if (nat.length !== 10) return null;
  return `+1${nat}`;
}

/** "(512) 555-0183" display formatting. */
export function formatPhone(raw: string | null | undefined): string {
  const nat = (raw ?? "").replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
  if (nat.length !== 10) return raw ?? "";
  return `(${nat.slice(0, 3)}) ${nat.slice(3, 6)}-${nat.slice(6)}`;
}

/** Mask all but final group of digits: "***-**-1234" or "••••". */
export function maskDigits(value: string | null | undefined, visible = 4): string {
  if (!value) return "";
  const digits = value.replace(/\D/g, "");
  if (digits.length <= visible) return "*".repeat(Math.max(3, digits.length)) + digits.slice(-2);
  return `${"*".repeat(digits.length - visible)}${digits.slice(-visible)}`;
}

export function maskEmail(email: string | null | undefined): string {
  if (!email || !email.includes("@")) return email ?? "";
  const [user, domain] = email.split("@");
  const head = user!.slice(0, 2);
  return `${head}${"*".repeat(Math.max(2, user!.length - 2))}@${domain}`;
}

export function formatCurrency(value: string | number | null | undefined): string {
  const n = Number(value ?? 0);
  return n.toLocaleString("en-US", { style: "currency", currency: "USD" });
}

export function initials(first?: string | null, last?: string | null): string {
  return `${first?.[0] ?? ""}${last?.[0] ?? ""}`.toUpperCase() || "?";
}
