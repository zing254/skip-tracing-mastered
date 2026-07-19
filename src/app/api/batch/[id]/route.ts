import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { batchJobs, batchRecords, bankClients, users } from "@/db/schema";
import { eq, desc, sql } from "drizzle-orm";
import { withApi, jsonError } from "@/lib/api";
import { requireUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/** GET /api/batch/:id — job detail + per-record outcomes (paginated). */
export const GET = withApi<Ctx>(async (req: NextRequest, ctx) => {
  await requireUser();
  const { id } = await ctx.params;
  const { searchParams } = new URL(req.url);
  const page = Math.max(1, Number(searchParams.get("page") ?? 1));
  const limit = Math.min(200, Math.max(1, Number(searchParams.get("limit") ?? 100)));
  const statusFilter = searchParams.get("status");

  const [job] = await db
    .select({
      id: batchJobs.id,
      fileName: batchJobs.fileName,
      status: batchJobs.status,
      totalRecords: batchJobs.totalRecords,
      processedRecords: batchJobs.processedRecords,
      locatedHigh: batchJobs.locatedHigh,
      locatedMed: batchJobs.locatedMed,
      notFound: batchJobs.notFound,
      complianceFlags: batchJobs.complianceFlags,
      startedAt: batchJobs.startedAt,
      completedAt: batchJobs.completedAt,
      createdAt: batchJobs.createdAt,
      bankName: bankClients.name,
      bankCode: bankClients.code,
      submitterFirst: users.firstName,
      submitterLast: users.lastName,
    })
    .from(batchJobs)
    .leftJoin(bankClients, eq(batchJobs.bankClientId, bankClients.id))
    .leftJoin(users, eq(batchJobs.submittedBy, users.id))
    .where(eq(batchJobs.id, id))
    .limit(1);

  if (!job) return jsonError(404, "Batch job not found");

  const where = statusFilter
    ? sql`${batchRecords.batchJobId} = ${id} and ${batchRecords.status} = ${statusFilter}`
    : sql`${batchRecords.batchJobId} = ${id}`;

  const records = await db
    .select()
    .from(batchRecords)
    .where(where)
    .orderBy(desc(batchRecords.confidenceScore), batchRecords.rowNumber)
    .limit(limit)
    .offset((page - 1) * limit);

  const [{ total }] = await db
    .select({ total: sql<number>`count(*)` })
    .from(batchRecords)
    .where(where);

  return NextResponse.json({ job, records, total: Number(total), page, limit });
});
