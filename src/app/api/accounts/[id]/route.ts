import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import {
  accounts,
  debtors,
  users,
  bankClients,
  contactRecords,
  complianceFlags,
  searchAuditLog,
  skipTraceResults,
  caseNotes,
  debtorNetworks,
  providerQueries,
  propertyRecords,
  legalRecords,
  employmentRecords,
  utilityRecords,
} from "@/db/schema";
import { eq, desc } from "drizzle-orm";
import { withApi, parseJson, jsonError } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { z } from "zod";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export const GET = withApi<Ctx>(async (_req: NextRequest, ctx) => {
  await requireUser();
  const { id } = await ctx.params;

  const [acct] = await db
    .select({
      id: accounts.id,
      accountNumber: accounts.accountNumber,
      balance: accounts.balance,
      openDate: accounts.openDate,
      chargeOffDate: accounts.chargeOffDate,
      lastPaymentDate: accounts.lastPaymentDate,
      skipTraceStatus: accounts.skipTraceStatus,
      failedCallAttempts: accounts.failedCallAttempts,
      mailReturned: accounts.mailReturned,
      emailBounced: accounts.emailBounced,
      daysNoContact: accounts.daysNoContact,
      priority: accounts.priority,
      notes: accounts.notes,
      lastTraceDate: accounts.lastTraceDate,
      nextRetraceDue: accounts.nextRetraceDue,
      updatedAt: accounts.updatedAt,
      createdAt: accounts.createdAt,
      debtorId: debtors.id,
      debtorFirstName: debtors.firstName,
      debtorLastName: debtors.lastName,
      debtorMiddleName: debtors.middleName,
      debtorAliases: debtors.aliases,
      debtorDob: debtors.dob,
      debtorGender: debtors.gender,
      debtorSsnLast4: debtors.ssnLast4,
      agentId: users.id,
      agentFirstName: users.firstName,
      agentLastName: users.lastName,
      agentRole: users.role,
      bankName: bankClients.name,
      bankCode: bankClients.code,
      bankContactName: bankClients.contactName,
    })
    .from(accounts)
    .innerJoin(debtors, eq(accounts.debtorId, debtors.id))
    .leftJoin(users, eq(accounts.assignedAgentId, users.id))
    .innerJoin(bankClients, eq(accounts.bankClientId, bankClients.id))
    .where(eq(accounts.id, id));

  if (!acct) return jsonError(404, "Account not found");

  const [
    contacts,
    flags,
    network,
    auditLogs,
    results,
    notes,
    queries,
    properties,
    legal,
    employments,
    utilities,
  ] = await Promise.all([
      db
        .select()
        .from(contactRecords)
        .where(eq(contactRecords.debtorId, acct.debtorId))
        .orderBy(desc(contactRecords.confidenceScore)),
      db
        .select()
        .from(complianceFlags)
        .where(eq(complianceFlags.debtorId, acct.debtorId))
        .orderBy(desc(complianceFlags.createdAt)),
      db
        .select()
        .from(debtorNetworks)
        .where(eq(debtorNetworks.debtorId, acct.debtorId)),
      db
        .select({
          id: searchAuditLog.id,
          dataSource: searchAuditLog.dataSource,
          permissiblePurpose: searchAuditLog.permissiblePurpose,
          resultSummary: searchAuditLog.resultSummary,
          searchTimestamp: searchAuditLog.searchTimestamp,
          agentFirstName: users.firstName,
          agentLastName: users.lastName,
        })
        .from(searchAuditLog)
        .leftJoin(users, eq(searchAuditLog.agentId, users.id))
        .where(eq(searchAuditLog.accountId, id))
        .orderBy(desc(searchAuditLog.searchTimestamp)),
      db
        .select()
        .from(skipTraceResults)
        .where(eq(skipTraceResults.accountId, id))
        .orderBy(desc(skipTraceResults.completedAt)),
      db
        .select({
          id: caseNotes.id,
          note: caseNotes.note,
          createdAt: caseNotes.createdAt,
          agentFirstName: users.firstName,
          agentLastName: users.lastName,
        })
        .from(caseNotes)
        .leftJoin(users, eq(caseNotes.agentId, users.id))
        .where(eq(caseNotes.accountId, id))
        .orderBy(desc(caseNotes.createdAt)),
      db
        .select()
        .from(providerQueries)
        .where(eq(providerQueries.accountId, id))
        .orderBy(desc(providerQueries.createdAt)),
      db
        .select()
        .from(propertyRecords)
        .where(eq(propertyRecords.debtorId, acct.debtorId))
        .orderBy(desc(propertyRecords.confidenceScore)),
      db
        .select()
        .from(legalRecords)
        .where(eq(legalRecords.debtorId, acct.debtorId))
        .orderBy(desc(legalRecords.filingDate)),
      db
        .select()
        .from(employmentRecords)
        .where(eq(employmentRecords.debtorId, acct.debtorId)),
      db
        .select()
        .from(utilityRecords)
        .where(eq(utilityRecords.debtorId, acct.debtorId)),
    ]);

  return NextResponse.json({
    account: acct,
    contacts,
    flags,
    network,
    auditLogs,
    results,
    notes,
    providerQueries: queries,
    properties,
    legal,
    employments,
    utilities,
  });
});

const patchSchema = z.object({
  status: z
    .enum(["pending", "in_progress", "located", "unresolved", "closed"])
    .optional(),
  note: z.string().trim().min(1).max(4000).optional(),
});

export const PATCH = withApi<Ctx>(async (req: NextRequest, ctx) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  const body = await parseJson(req, patchSchema);

  const [existing] = await db
    .select({ id: accounts.id })
    .from(accounts)
    .where(eq(accounts.id, id))
    .limit(1);
  if (!existing) return jsonError(404, "Account not found");

  if (body.status) {
    await db
      .update(accounts)
      .set({ skipTraceStatus: body.status, updatedAt: new Date() })
      .where(eq(accounts.id, id));
  }
  if (body.note) {
    await db.insert(caseNotes).values({
      accountId: id,
      agentId: user.id,
      note: body.note,
    });
  }

  return NextResponse.json({ success: true });
});
