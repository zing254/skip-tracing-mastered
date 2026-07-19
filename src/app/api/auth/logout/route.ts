import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { withApi } from "@/lib/api";
import {
  SESSION_COOKIE,
  revokeSessionByToken,
  unsignSessionCookie,
} from "@/lib/auth";

export const dynamic = "force-dynamic";

/** POST /api/auth/logout → revoke session + clear cookie. */
export const POST = withApi(async (_req: NextRequest) => {
  const store = await cookies();
  const raw = store.get(SESSION_COOKIE)?.value;
  if (raw) {
    const token = unsignSessionCookie(raw);
    if (token) await revokeSessionByToken(token);
  }
  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE, "", {
    httpOnly: true,
    path: "/",
    expires: new Date(0),
  });
  return res;
});
