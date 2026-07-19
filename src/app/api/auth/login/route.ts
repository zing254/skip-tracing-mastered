import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { users } from "@/db/schema";
import { eq } from "drizzle-orm";
import { withApi, parseJson, clientIp, jsonError } from "@/lib/api";
import { rateLimit } from "@/lib/rate-limit";
import { loginSchema } from "@/lib/validation";
import {
  SESSION_COOKIE,
  createSession,
  signSessionCookie,
  verifyPassword,
} from "@/lib/auth";

export const dynamic = "force-dynamic";

/**
 * POST /api/auth/login
 * Body: { email, password } → sets an httpOnly signed session cookie.
 */
export const POST = withApi(async (req: NextRequest) => {
  const ip = clientIp(req);
  const rl = rateLimit(`login:${ip}`, 10, 60_000);
  if (!rl.ok) {
    return jsonError(429, "Too many login attempts. Try again later.");
  }

  const { email, password } = await parseJson(req, loginSchema);

  const allowlist = process.env.AUTH_ALLOWLIST;
  if (allowlist) {
    const allowed = allowlist.split(",").map((e) => e.trim().toLowerCase());
    if (!allowed.includes(email.toLowerCase())) {
      return jsonError(403, "This account is not on the access allowlist");
    }
  }

  const [user] = await db
    .select()
    .from(users)
    .where(eq(users.email, email.toLowerCase().trim()))
    .limit(1);

  // Uniform error regardless of which part failed (prevents enumeration).
  const invalid = jsonError(401, "Invalid email or password");
  if (!user || !user.isActive) return invalid;
  if (!verifyPassword(password, user.passwordHash)) return invalid;

  const { token, expiresAt } = await createSession({
    userId: user.id,
    ipAddress: ip,
    userAgent: req.headers.get("user-agent"),
  });

  const res = NextResponse.json({
    user: {
      id: user.id,
      firstName: user.firstName,
      lastName: user.lastName,
      email: user.email,
      role: user.role,
    },
    expiresAt,
  });

  res.cookies.set(SESSION_COOKIE, signSessionCookie(token), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: expiresAt,
  });
  return res;
});
