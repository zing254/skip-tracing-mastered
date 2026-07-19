import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { batchJobs, batchRecords } from "@/db/schema";
import { eq } from "drizzle-orm";
import { withApi, jsonError } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { toCsv } from "@/lib/csv";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/** GET /api/export/batch/:id — CSV of every processed record in a batch job. */
export const GET = withApi<Ctx>(async (_req: NextRequest, ctx) => {
  await requireUser();
  const { id } = await ctx.params;

  const [job] = await db
    .select({ fileName: batchJobs.fileName })
    .from(batchJobs)
    .where(eq(batchJobs.id, id))
    .limit(1);
  if (!job) return jsonError(404, "Batch job not found");

  const records = await db
    .select()
    .from(batchRecords)
    .where(eq(batchRecords.batchJobId, id))
    .orderBy(batchRecords.rowNumber);

  const csv = toCsv(
    [
      "row", "input_name", "ssn_last4", "dob", "account_number", "status",
      "best_address", "best_phone", "best_email", "confidence", "compliance_flag",
    ],
    records.map((r) => [
      r.rowNumber, r.inputFullName ?? "", r.inputSsnLast4 ?? "", r.inputDob ?? "",
      r.inputAccountNumber ?? "", r.status, r.bestAddress ?? "", r.bestPhone ?? "",
      r.bestEmail ?? "", r.confidenceScore ?? "", r.complianceFlag ?? "",
    ])
  );

  const base = (job.fileName ?? "batch").replace(/\.csv$/i, "");
  return new NextResponse(csv, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${base}_results.csv"`,
    },
  });
});
