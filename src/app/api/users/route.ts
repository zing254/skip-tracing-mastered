import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { users, bankClients } from "@/db/schema";
import { eq } from "drizzle-orm";
import { withApi } from "@/lib/api";
import { requireUser, ROLE_LABELS, type UserRole } from "@/lib/auth";

export const dynamic = "force-dynamic";

/** GET /api/users — directory of agents (names, roles; no credentials). */
export const GET = withApi(async (_req: NextRequest) => {
  await requireUser();
  const allUsers = await db
    .select({
      id: users.id,
      firstName: users.firstName,
      lastName: users.lastName,
      email: users.email,
      role: users.role,
      isActive: users.isActive,
      lastLoginAt: users.lastLoginAt,
      bankName: bankClients.name,
    })
    .from(users)
    .leftJoin(bankClients, eq(users.bankClientId, bankClients.id))
    .orderBy(users.firstName);

  return NextResponse.json({
    users: allUsers.map((u) => ({ ...u, roleLabel: ROLE_LABELS[u.role as UserRole] })),
  });
});
