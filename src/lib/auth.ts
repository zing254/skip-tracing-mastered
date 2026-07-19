import { cookies } from "next/headers";
import { db } from "@/db";
import { sessions, users, type User } from "@/db/schema";
import { and, eq, gt, isNull } from "drizzle-orm";
import {
  generateSessionToken,
  hashSessionToken,
  hmac,
  hashPassword,
  verifyPassword,
} from "./crypto";

import { SESSION_COOKIE } from "./session-const";
export { SESSION_COOKIE };
const DEFAULT_TTL_HOURS = 12;

export { hashPassword, verifyPassword };

export type UserRole = User["role"];

export const ROLE_LABELS: Record<UserRole, string> = {
  skip_trace_agent: "Skip Trace Agent",
  senior_analyst: "Senior Analyst",
  batch_manager: "Batch Manager",
  compliance_officer: "Compliance Officer",
  bank_client: "Bank Client",
  system_admin: "System Admin",
};

/** Roles allowed to run traces */
const TRACE_ROLES: UserRole[] = [
  "skip_trace_agent",
  "senior_analyst",
  "batch_manager",
  "system_admin",
];
/** Roles allowed to submit/manage batch jobs */
const BATCH_ROLES: UserRole[] = ["batch_manager", "senior_analyst", "system_admin"];
/** Roles allowed to resolve compliance flags */
const COMPLIANCE_ROLES: UserRole[] = ["compliance_officer", "system_admin"];

export function canTrace(role: UserRole) {
  return TRACE_ROLES.includes(role);
}
export function canManageBatches(role: UserRole) {
  return BATCH_ROLES.includes(role);
}
export function canResolveFlags(role: UserRole) {
  return COMPLIANCE_ROLES.includes(role);
}

function ttlMs(): number {
  const hours = Number(process.env.SESSION_TTL_HOURS ?? DEFAULT_TTL_HOURS);
  return Math.max(1, hours) * 60 * 60 * 1000;
}

/** Serialize token into a signed cookie value: `<token>.<hmac>` */
export function signSessionCookie(token: string): string {
  return `${token}.${hmac(token)}`;
}

export function unsignSessionCookie(value: string): string | null {
  const idx = value.lastIndexOf(".");
  if (idx <= 0) return null;
  const token = value.slice(0, idx);
  const sig = value.slice(idx + 1);
  return hmac(token) === sig ? token : null;
}

export async function createSession(opts: {
  userId: string;
  ipAddress?: string | null;
  userAgent?: string | null;
}): Promise<{ token: string; expiresAt: Date }> {
  const token = generateSessionToken();
  const expiresAt = new Date(Date.now() + ttlMs());
  await db.insert(sessions).values({
    tokenHash: hashSessionToken(token),
    userId: opts.userId,
    expiresAt,
    ipAddress: opts.ipAddress ?? null,
    userAgent: opts.userAgent ?? null,
  });
  await db
    .update(users)
    .set({ lastLoginAt: new Date() })
    .where(eq(users.id, opts.userId));
  return { token, expiresAt };
}

export async function revokeSessionByToken(token: string): Promise<void> {
  await db
    .update(sessions)
    .set({ revokedAt: new Date() })
    .where(eq(sessions.tokenHash, hashSessionToken(token)));
}

export interface AuthContext {
  user: Pick<
    User,
    "id" | "firstName" | "lastName" | "email" | "role" | "bankClientId" | "isActive"
  >;
  token: string;
}

export async function resolveSessionToken(token: string): Promise<AuthContext | null> {
  const tokenHash = hashSessionToken(token);
  const rows = await db
    .select({
      sessionToken: sessions.tokenHash,
      user: {
        id: users.id,
        firstName: users.firstName,
        lastName: users.lastName,
        email: users.email,
        role: users.role,
        bankClientId: users.bankClientId,
        isActive: users.isActive,
      },
    })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .where(
      and(
        eq(sessions.tokenHash, tokenHash),
        gt(sessions.expiresAt, new Date()),
        isNull(sessions.revokedAt)
      )
    )
    .limit(1);

  const row = rows[0];
  if (!row || !row.user.isActive) return null;
  return { user: row.user, token };
}

/**
 * Read the current session from the request cookies (Server Components,
 * Server Actions, Route Handlers). Returns null when unauthenticated.
 */
export async function getSession(): Promise<AuthContext | null> {
  const store = await cookies();
  const raw = store.get(SESSION_COOKIE)?.value;
  if (!raw) return null;
  const token = unsignSessionCookie(raw);
  if (!token) return null;
  return resolveSessionToken(token);
}

export class ApiAuthError extends Error {
  constructor(
    public status: 401 | 403,
    message: string
  ) {
    super(message);
  }
}

/**
 * Throws 401 when unauthenticated; optionally enforces an RBAC predicate.
 * Returns the authenticated user.
 */
export async function requireUser(
  predicate?: (role: UserRole) => boolean
): Promise<AuthContext["user"]> {
  const ctx = await getSession();
  if (!ctx) throw new ApiAuthError(401, "Authentication required");
  if (predicate && !predicate(ctx.user.role)) {
    throw new ApiAuthError(403, "You do not have permission to perform this action");
  }
  return ctx.user;
}
