import { NextRequest, NextResponse, after } from "next/server";
import { db } from "@/db";
import { batchJobs, bankClients, users } from "@/db/schema";
import { eq, desc } from "drizzle-orm";
import { withApi, jsonError } from "@/lib/api";
import { requireUser, canManageBatches } from "@/lib/auth";
import {
  createBatchJob,
  parseBatchCsv,
  processBatchJob,
  validateBatchUpload,
  defaultBankClientId,
} from "@/lib/batch/processor";

export const dynamic = "force-dynamic";

export const GET = withApi(async (_req: NextRequest) => {
  await requireUser();
  const jobs = await db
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
    .orderBy(desc(batchJobs.createdAt));

  return NextResponse.json({ jobs });
});

const MAX_CSV_BYTES = 2 * 1024 * 1024; // 2MB

/**
 * POST /api/batch — multipart/form-data CSV upload:
 *   fields: file=<csv>, bankClientId? (defaults to the first active bank)
 * The job is created and processing starts in the background (after the
 * response); poll GET /api/batch or /api/batch/:id for progress.
 */
export const POST = withApi(async (req: NextRequest) => {
  const user = await requireUser(canManageBatches);

  const contentType = req.headers.get("content-type") ?? "";
  let fileName = `batch_${Date.now()}.csv`;
  let bankClientId: string | null = null;
  let csvText: string | null = null;

  if (contentType.includes("multipart/form-data")) {
    const form = await req.formData();
    const file = form.get("file");
    const bankIdField = form.get("bankClientId");
    if (typeof bankIdField === "string" && bankIdField) bankClientId = bankIdField;
    if (!(file instanceof File)) {
      return jsonError(400, "A CSV file upload is required (field name: file)");
    }
    if (file.size > MAX_CSV_BYTES) {
      return jsonError(413, "CSV exceeds the 2MB upload limit");
    }
    fileName = file.name || fileName;
    csvText = await file.text();
  } else if (contentType.includes("application/json")) {
    const body = (await req.json()) as { fileName?: string; bankClientId?: string; csv?: string };
    if (body.fileName) fileName = body.fileName;
    if (body.bankClientId) bankClientId = body.bankClientId;
    csvText = body.csv ?? null;
  } else {
    return jsonError(415, "Use multipart/form-data (file upload) or application/json {csv}");
  }

  if (!csvText) return jsonError(400, "CSV content is required");

  const records = parseBatchCsv(csvText);
  const validationError = validateBatchUpload(records);
  if (validationError) return jsonError(422, validationError);

  const job = await createBatchJob({
    bankClientId: bankClientId ?? (await defaultBankClientId()),
    submittedBy: user.id,
    fileName,
    records,
  });

  // Kick off the background pipeline after the response is sent.
  const jobId = job.id;
  after(async () => {
    await processBatchJob(jobId).catch((err) =>
      console.error("[batch] background processing error", err)
    );
  });

  return NextResponse.json({ job, recordCount: records.length }, { status: 201 });
});
