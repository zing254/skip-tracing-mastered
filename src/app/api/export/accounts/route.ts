import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { accounts, debtors, users, bankClients } from "@/db/schema";
import { eq, ilike, or, and, sql, desc, asc } from "drizzle-orm";
import { withApi } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { accountFiltersSchema } from "@/lib/validation";
import { toCsv } from "@/lib/csv";

export const dynamic = "force-dynamic";

/**
 * GET /api/export/accounts?status=&search=&sort=  → CSV download of the
 * current case-queue view (same filters as /api/accounts, capped at 10k rows).
 */
export const GET = withApi(async (req: NextRequest) => {
  await requireUser();
  const { searchParams } = new URL(req.url);
  const filters = accountFiltersSchema
    .omit({ page: true, limit: true })
    .parse({
      status: searchParams.get("status") ?? "all",
      search: searchParams.get("search") ?? undefined,
      sort: searchParams.get("sort") ?? "priority",
    });

  const conditions = [];
  if (filters.status !== "all") {
    conditions.push(eq(accounts.skipTraceStatus, filters.status as never));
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
    filters.sort === "balance"
      ? desc(sql`CAST(${accounts.balance} AS NUMERIC)`)
      : filters.sort === "daysNoContact"
        ? desc(accounts.daysNoContact)
        : asc(accounts.priority);

  const rows = await db
    .select({
      accountNumber: accounts.accountNumber,
      firstName: debtors.firstName,
      lastName: debtors.lastName,
      dob: debtors.dob,
      ssnLast4: debtors.ssnLast4,
      balance: accounts.balance,
      status: accounts.skipTraceStatus,
      priority: accounts.priority,
      daysNoContact: accounts.daysNoContact,
      failedCallAttempts: accounts.failedCallAttempts,
      mailReturned: accounts.mailReturned,
      emailBounced: accounts.emailBounced,
      lastTraceDate: accounts.lastTraceDate,
      agent: sql<string>`coalesce(${users.firstName} || ' ' || ${users.lastName}, '')`,
      bank: bankClients.name,
    })
    .from(accounts)
    .innerJoin(debtors, eq(accounts.debtorId, debtors.id))
    .leftJoin(users, eq(accounts.assignedAgentId, users.id))
    .innerJoin(bankClients, eq(accounts.bankClientId, bankClients.id))
    .where(whereClause)
    .orderBy(orderCol)
    .limit(10000);

  const csv = toCsv(
    [
      "account_number", "debtor_first_name", "debtor_last_name", "dob", "ssn_last4",
      "balance", "status", "priority", "days_no_contact", "failed_call_attempts",
      "mail_returned", "email_bounced", "last_trace_date", "assigned_agent", "bank",
    ],
    rows.map((r) => [
      r.accountNumber, r.firstName, r.lastName, r.dob ?? "", r.ssnLast4 ?? "",
      r.balance, r.status, r.priority, r.daysNoContact, r.failedCallAttempts,
      r.mailReturned, r.emailBounced,
      r.lastTraceDate ? new Date(r.lastTraceDate).toISOString() : "",
      r.agent, r.bank,
    ])
  );

  return new NextResponse(csv, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="accounts_export_${new Date()
        .toISOString()
        .slice(0, 10)}.csv"`,
    },
  });
});
