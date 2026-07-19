import { NextRequest, NextResponse } from "next/server";
import { withApi } from "@/lib/api";
import {
  getSession,
  canTrace,
  canManageBatches,
  canResolveFlags,
  ROLE_LABELS,
} from "@/lib/auth";

export const dynamic = "force-dynamic";

/** GET /api/auth/me → current user profile + permission map (401 if anonymous). */
export const GET = withApi(async (_req: NextRequest) => {
  const ctx = await getSession();
  if (!ctx) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  const { user } = ctx;
  return NextResponse.json({
    user: {
      id: user.id,
      firstName: user.firstName,
      lastName: user.lastName,
      email: user.email,
      role: user.role,
      roleLabel: ROLE_LABELS[user.role],
      permissions: {
        trace: canTrace(user.role),
        batches: canManageBatches(user.role),
        compliance: canResolveFlags(user.role),
      },
    },
  });
});
