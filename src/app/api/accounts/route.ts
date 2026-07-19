import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import {
  accounts,
  debtors,
  users,
  bankClients,
  complianceFlags,
} from "@/db/schema";
import { eq, ilike, or, and, sql, desc, asc } from "drizzle-orm";
import { withApi } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { accountFiltersSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export const GET = withApi(async (req: NextRequest) => {
  await requireUser();

  const { searchParams } = new URL(req.url);
  const filters = accountFiltersSchema.parse({
    status: searchParams.get("status") ?? "all",
    search: searchParams.get("search") ?? undefined,
    bank: searchParams.get("bank") ?? undefined,
    sort: searchParams.get("sort") ?? "priority",
    page: searchParams.get("page") ?? "1",
    limit: searchParams.get("limit") ?? "20",
  });
  const { sort, page, limit } = filters;
  const offset = (page - 1) * limit;

  const conditions = [];

  if (filters.status !== "all") {
    conditions.push(
      eq(
        accounts.skipTraceStatus,
        filters.status as "pending" | "in_progress" | "located" | "unresolved" | "closed"
      )
    );
  }
  if (filters.bank) {
    conditions.push(eq(accounts.bankClientId, filters.bank));
  }
  if (filters.search) {
    conditions.push(
      or(
        ilike(debtors.firstName, `%${filters.search}%`),
        ilike(debtors.lastName, `%${filters.search}%`),
        ilike(accounts.accountNumber, `%${filters.search}%`)
      )
    );
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const orderCol =
    sort === "balance"
      ? desc(sql`CAST(${accounts.balance} AS NUMERIC)`)
      : sort === "daysNoContact"
        ? desc(accounts.daysNoContact)
        : sort === "updatedAt"
          ? desc(accounts.updatedAt)
          : asc(accounts.priority);

  const rows = await db
    .select({
      id: accounts.id,
      accountNumber: accounts.accountNumber,
      balance: accounts.balance,
      skipTraceStatus: accounts.skipTraceStatus,
      failedCallAttempts: accounts.failedCallAttempts,
      mailReturned: accounts.mailReturned,
      emailBounced: accounts.emailBounced,
      daysNoContact: accounts.daysNoContact,
      priority: accounts.priority,
      chargeOffDate: accounts.chargeOffDate,
      lastTraceDate: accounts.lastTraceDate,
      nextRetraceDue: accounts.nextRetraceDue,
      updatedAt: accounts.updatedAt,
      debtorId: debtors.id,
      debtorFirstName: debtors.firstName,
      debtorLastName: debtors.lastName,
      debtorDob: debtors.dob,
      debtorSsnLast4: debtors.ssnLast4,
      agentFirstName: users.firstName,
      agentLastName: users.lastName,
      bankName: bankClients.name,
      bankCode: bankClients.code,
      hasComplianceFlag: sql<boolean>`EXISTS (
          SELECT 1 FROM compliance_flags cf
          WHERE cf.account_id = ${accounts.id}
          AND cf.is_active = true
        )`,
    })
    .from(accounts)
    .innerJoin(debtors, eq(accounts.debtorId, debtors.id))
    .leftJoin(users, eq(accounts.assignedAgentId, users.id))
    .innerJoin(bankClients, eq(accounts.bankClientId, bankClients.id))
    .where(whereClause)
    .orderBy(orderCol)
    .limit(limit)
    .offset(offset);

  const [{ total }] = await db
    .select({ total: sql<number>`count(*)` })
    .from(accounts)
    .innerJoin(debtors, eq(accounts.debtorId, debtors.id))
    .where(whereClause);

  return NextResponse.json({
    accounts: rows,
    total: Number(total),
    page,
    limit,
  });
});
