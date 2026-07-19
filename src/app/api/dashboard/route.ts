import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { accounts, complianceFlags, batchJobs, kpiSnapshots, users } from "@/db/schema";
import { eq, count, sql, desc, gte } from "drizzle-orm";
import { withApi } from "@/lib/api";
import { requireUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export const GET = withApi(async (_req: NextRequest) => {
  await requireUser();

  const statusCounts = await db
    .select({ status: accounts.skipTraceStatus, count: count() })
    .from(accounts)
    .groupBy(accounts.skipTraceStatus);

  const recentFlags = await db
    .select({
      id: complianceFlags.id,
      flagType: complianceFlags.flagType,
      flagDate: complianceFlags.flagDate,
      notes: complianceFlags.notes,
      accountId: complianceFlags.accountId,
    })
    .from(complianceFlags)
    .where(eq(complianceFlags.isActive, true))
    .orderBy(desc(complianceFlags.createdAt))
    .limit(5);

  const activeBatches = await db
    .select()
    .from(batchJobs)
    .where(eq(batchJobs.status, "processing"))
    .limit(3);

  const since = new Date();
  since.setDate(since.getDate() - 30);
  const kpiTrend = await db
    .select()
    .from(kpiSnapshots)
    .where(gte(kpiSnapshots.snapshotDate, since.toISOString().slice(0, 10)))
    .orderBy(desc(kpiSnapshots.snapshotDate))
    .limit(14);

  const topAgents = await db
    .select({
      id: users.id,
      firstName: users.firstName,
      lastName: users.lastName,
      role: users.role,
      located: sql<number>`count(case when ${accounts.skipTraceStatus} = 'located' then 1 end)`,
      inProgress: sql<number>`count(case when ${accounts.skipTraceStatus} = 'in_progress' then 1 end)`,
      total: count(),
    })
    .from(users)
    .leftJoin(accounts, eq(accounts.assignedAgentId, users.id))
    .groupBy(users.id, users.firstName, users.lastName, users.role)
    .having(sql`count(${accounts.id}) > 0`)
    .orderBy(sql`count(case when ${accounts.skipTraceStatus} = 'located' then 1 end) desc`)
    .limit(5);

  const totalCounts: Record<string, number> = {};
  for (const row of statusCounts) totalCounts[row.status] = Number(row.count);

  const pending = totalCounts["pending"] ?? 0;
  const inProgress = totalCounts["in_progress"] ?? 0;
  const located = totalCounts["located"] ?? 0;
  const unresolved = totalCounts["unresolved"] ?? 0;
  const closed = totalCounts["closed"] ?? 0;
  const total = pending + inProgress + located + unresolved + closed;
  const locateRate = total > 0 ? ((located / total) * 100).toFixed(1) : "0.0";

  return NextResponse.json({
    summary: { pending, inProgress, located, unresolved, closed, total, locateRate },
    recentFlags,
    activeBatches,
    kpiTrend: kpiTrend.reverse(),
    topAgents,
  });
});
