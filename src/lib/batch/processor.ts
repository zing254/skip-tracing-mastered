import { db } from "@/db";
import {
  accounts,
  batchJobs,
  batchRecords,
  debtors,
  bankClients,
} from "@/db/schema";
import { and, eq, ilike, sql } from "drizzle-orm";
import { parseCsvWithHeader, type CsvRecord } from "../csv";
import { providerAdapters } from "../tracing/providers";
import { computeOutcome } from "../tracing/scoring";
import { runSkipTrace } from "../tracing/waterfall";
import type { DebtorIdentity } from "../tracing/types";
import { normalizePhone } from "../format";

/**
 * Batch skip-tracing pipeline:
 *
 *  1. A CSV upload is parsed into `batch_records` rows (queued).
 *  2. The background processor walks the queue; for each row it tries to
 *     match an existing account (account number → name+SSN4+dob fallback).
 *  3. Matched rows run the FULL waterfall (persisting contacts/audit/etc.);
 *     unmatched rows run a lightweight vendor simulation for reporting only.
 *  4. Aggregate counters on `batch_jobs` are kept up-to-date as rows land.
 */

// ─── CSV ingestion ────────────────────────────────────────────────────────────

export interface BatchInputRecord {
  fullName?: string;
  firstName?: string;
  lastName?: string;
  ssnLast4?: string;
  dob?: string;
  accountNumber?: string;
  lastKnownAddress?: string;
}

const NAME_KEYS = ["full_name", "name", "debtor_name"];
const FIRST_KEYS = ["first_name", "firstname", "first"];
const LAST_KEYS = ["last_name", "lastname", "last"];
const SSN_KEYS = ["ssn_last4", "ssn4", "last4", "ssn"];
const DOB_KEYS = ["dob", "date_of_birth", "birthdate"];
const ACCT_KEYS = ["account_number", "account", "account_no", "acct", "account_id"];
const ADDR_KEYS = ["last_known_address", "address", "last_address"];

function pick(rec: CsvRecord, keys: string[]): string | undefined {
  for (const k of keys) {
    const v = rec[k];
    if (v) return v;
  }
  return undefined;
}

export function parseBatchCsv(text: string): BatchInputRecord[] {
  const raw = parseCsvWithHeader(text);
  return raw
    .map((rec) => {
      const fullName = pick(rec, NAME_KEYS);
      let firstName = pick(rec, FIRST_KEYS);
      let lastName = pick(rec, LAST_KEYS);
      if (fullName && (!firstName || !lastName)) {
        const parts = fullName.trim().split(/\s+/);
        if (!firstName && parts.length >= 1) firstName = parts[0];
        if (!lastName && parts.length >= 2) lastName = parts.slice(1).join(" ");
      }
      const ssnRaw = pick(rec, SSN_KEYS)?.replace(/\D/g, "") ?? "";
      const ssnLast4 = ssnRaw.slice(-4) || undefined;
      return {
        fullName: (fullName ?? [firstName, lastName].filter(Boolean).join(" ")) || undefined,
        firstName,
        lastName,
        ssnLast4,
        dob: pick(rec, DOB_KEYS),
        accountNumber: pick(rec, ACCT_KEYS),
        lastKnownAddress: pick(rec, ADDR_KEYS),
      } satisfies BatchInputRecord;
    })
    .filter((r) => r.firstName && r.lastName);
}

// ─── Job creation ─────────────────────────────────────────────────────────────

export async function createBatchJob(opts: {
  bankClientId: string;
  submittedBy: string;
  fileName: string;
  records: BatchInputRecord[];
}) {
  const [job] = await db
    .insert(batchJobs)
    .values({
      bankClientId: opts.bankClientId,
      submittedBy: opts.submittedBy,
      fileName: opts.fileName,
      status: "queued",
      totalRecords: opts.records.length,
      processedRecords: 0,
    })
    .returning();

  if (opts.records.length > 0) {
    await db.insert(batchRecords).values(
      opts.records.map((r, idx) => ({
        batchJobId: job!.id,
        rowNumber: idx + 1,
        inputFullName: r.fullName ?? null,
        inputSsnLast4: r.ssnLast4 ?? null,
        inputDob: r.dob ?? null,
        inputLastKnownAddress: r.lastKnownAddress ?? null,
        inputAccountNumber: r.accountNumber ?? null,
        status: "queued" as const,
      }))
    );
  }

  return job!;
}

// ─── Matching ────────────────────────────────────────────────────────────────

export async function matchAccount(
  rec: BatchInputRecord
): Promise<string | null> {
  if (rec.accountNumber) {
    const [hit] = await db
      .select({ id: accounts.id })
      .from(accounts)
      .where(ilike(accounts.accountNumber, rec.accountNumber.trim()))
      .limit(1);
    if (hit) return hit.id;
  }
  if (rec.firstName && rec.lastName) {
    const conditions = [
      ilike(debtors.firstName, rec.firstName.trim()),
      ilike(debtors.lastName, rec.lastName.trim()),
    ];
    if (rec.ssnLast4) conditions.push(eq(debtors.ssnLast4, rec.ssnLast4));
    const [hit] = await db
      .select({ id: accounts.id })
      .from(accounts)
      .innerJoin(debtors, eq(accounts.debtorId, debtors.id))
      .where(and(...conditions))
      .limit(1);
    if (hit) return hit.id;
  }
  return null;
}

// ─── Processing ───────────────────────────────────────────────────────────────

interface RowOutcome {
  status: "located" | "partial" | "not_found" | "flagged";
  bestAddress?: string | null;
  bestPhone?: string | null;
  bestEmail?: string | null;
  confidence: number;
  complianceFlag?: string | null;
  accountId?: string | null;
}

/** Map a batch outcome into the per-row status + job aggregates. */
async function applyRowOutcome(
  jobId: string,
  recordId: string,
  outcome: RowOutcome
) {
  await db
    .update(batchRecords)
    .set({
      status: outcome.status,
      bestAddress: outcome.bestAddress ?? null,
      bestPhone: outcome.bestPhone ?? null,
      bestEmail: outcome.bestEmail ?? null,
      confidenceScore: String(outcome.confidence.toFixed(2)),
      complianceFlag: outcome.complianceFlag ?? null,
      accountId: outcome.accountId ?? null,
      processedAt: new Date(),
    })
    .where(eq(batchRecords.id, recordId));

  const jobUpdates: Record<string, unknown> = {
    processedRecords: sql`processed_records + 1`,
  };
  if (outcome.status === "located") {
    jobUpdates[
      outcome.confidence >= 0.75 ? "locatedHigh" : "locatedMed"
    ] = outcome.confidence >= 0.75 ? sql`located_high + 1` : sql`located_med + 1`;
  } else if (outcome.status === "partial") {
    jobUpdates.locatedMed = sql`located_med + 1`;
  } else {
    jobUpdates.notFound = sql`not_found + 1`;
  }
  if (outcome.complianceFlag) {
    jobUpdates.complianceFlags = sql`compliance_flags_count + 1`;
  }

  await db
    .update(batchJobs)
    .set(jobUpdates as never)
    .where(eq(batchJobs.id, jobId));
}

export async function processBatchJob(jobId: string): Promise<void> {
  const [job] = await db
    .select({ submitter: batchJobs.submittedBy })
    .from(batchJobs)
    .where(eq(batchJobs.id, jobId))
    .limit(1);
  if (!job) return;

  await db
    .update(batchJobs)
    .set({ status: "processing", startedAt: new Date() })
    .where(eq(batchJobs.id, jobId));

  try {
    const queued = await db
      .select()
      .from(batchRecords)
      .where(and(eq(batchRecords.batchJobId, jobId), eq(batchRecords.status, "queued")));

    for (const rec of queued) {
      const identity: DebtorIdentity = {
        firstName: rec.inputFullName?.split(/\s+/)[0] ?? "Unknown",
        lastName: rec.inputFullName?.split(/\s+/).slice(1).join(" ") || "Unknown",
        ssnLast4: rec.inputSsnLast4,
        dob: rec.inputDob,
        lastKnownAddress: rec.inputLastKnownAddress,
      };

      const accountId = await matchAccount({
        fullName: rec.inputFullName ?? undefined,
        accountNumber: rec.inputAccountNumber ?? undefined,
        ssnLast4: rec.inputSsnLast4 ?? undefined,
      });

      if (accountId) {
        // Full persistence path — real waterfall into the case file.
        const out = await runSkipTrace({
          accountId,
          agentId: job.submitter,
          traceType: "batch",
          batchJobId: jobId,
        });
        const flag = out.complianceHits[0]?.flagType ?? null;
        await applyRowOutcome(jobId, rec.id, {
          status: flag
            ? "flagged"
            : out.resultStatus === "located"
              ? "located"
              : out.resultStatus === "partial"
                ? "partial"
                : "not_found",
          bestAddress: out.bestAddress?.full ?? null,
          bestPhone: out.bestPhone ? normalizePhone(out.bestPhone.number) : null,
          bestEmail: out.bestEmail?.address ?? null,
          confidence: out.confidenceScore,
          complianceFlag: flag,
          accountId,
        });
      } else {
        // Reporting-only path for rows that don't map to an account.
        const locateQueries = [];
        for (const adapter of providerAdapters.filter((a) => a.kind === "locate")) {
          locateQueries.push(await adapter.query(identity, ""));
          if (computeOutcome(locateQueries).confidenceScore >= 0.85) break;
        }
        const out = computeOutcome(locateQueries);
        const flag = out.complianceHits[0]?.flagType ?? null;
        await applyRowOutcome(jobId, rec.id, {
          status: flag
            ? "flagged"
            : out.resultStatus === "located"
              ? "located"
              : out.resultStatus === "partial"
                ? "partial"
                : "not_found",
          bestAddress: out.bestAddress?.full ?? null,
          bestPhone: out.bestPhone ? normalizePhone(out.bestPhone.number) : null,
          bestEmail: out.bestEmail?.address ?? null,
          confidence: out.confidenceScore,
          complianceFlag: flag,
        });
      }
    }

    await db
      .update(batchJobs)
      .set({ status: "complete", completedAt: new Date() })
      .where(eq(batchJobs.id, jobId));
  } catch (err) {

    console.error(`[batch] Job ${jobId} failed:`, err);
    await db
      .update(batchJobs)
      .set({ status: "failed", completedAt: new Date() })
      .where(eq(batchJobs.id, jobId));
    throw err;
  }
}

const MAX_BATCH_ROWS = 1000;

export function validateBatchUpload(records: BatchInputRecord[]): string | null {
  if (records.length === 0) {
    return "No valid records found. Required columns: full_name (or first_name + last_name); optional: ssn_last4, dob, account_number, last_known_address.";
  }
  if (records.length > MAX_BATCH_ROWS) {
    return `Batch exceeds the ${MAX_BATCH_ROWS}-record limit.`;
  }
  return null;
}

/** Demo-friendly fallback bank when an upload doesn't specify one. */
export async function defaultBankClientId(): Promise<string> {
  const [bank] = await db
    .select({ id: bankClients.id })
    .from(bankClients)
    .where(eq(bankClients.isActive, true))
    .orderBy(bankClients.createdAt)
    .limit(1);
  if (!bank) throw new Error("No active bank client configured");
  return bank.id;
}
