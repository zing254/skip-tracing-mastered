import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { searchAuditLog, accounts, debtors, users } from "@/db/schema";
import { eq, desc, ilike, gte, lte, and, sql } from "drizzle-orm";
import { withApi } from "@/lib/api";
import { requireUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export const GET = withApi(async (req: NextRequest) => {
  await requireUser();
  const { searchParams } = new URL(req.url);
  const agentFilter = searchParams.get("agent");
  const sourceFilter = searchParams.get("source");
  const from = searchParams.get("from"); // YYYY-MM-DD
  const to = searchParams.get("to");
  const page = Math.max(1, parseInt(searchParams.get("page") ?? "1", 10));
  const limit = Math.min(100, Math.max(1, parseInt(searchParams.get("limit") ?? "25", 10)));
  const offset = (page - 1) * limit;

  const conditions = [];
  if (agentFilter) conditions.push(eq(searchAuditLog.agentId, agentFilter));
  if (sourceFilter) conditions.push(ilike(searchAuditLog.dataSource, `%${sourceFilter}%`));
  if (from) conditions.push(gte(searchAuditLog.searchTimestamp, new Date(`${from}T00:00:00Z`)));
  if (to) conditions.push(lte(searchAuditLog.searchTimestamp, new Date(`${to}T23:59:59Z`)));
  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const rows = await db
    .select({
      id: searchAuditLog.id,
      dataSource: searchAuditLog.dataSource,
      permissiblePurpose: searchAuditLog.permissiblePurpose,
      queryInput: searchAuditLog.queryInput,
      resultSummary: searchAuditLog.resultSummary,
      searchTimestamp: searchAuditLog.searchTimestamp,
      accountNumber: accounts.accountNumber,
      accountId: accounts.id,
      debtorFirst: debtors.firstName,
      debtorLast: debtors.lastName,
      agentFirst: users.firstName,
      agentLast: users.lastName,
      agentRole: users.role,
    })
    .from(searchAuditLog)
    .leftJoin(accounts, eq(searchAuditLog.accountId, accounts.id))
    .leftJoin(debtors, eq(accounts.debtorId, debtors.id))
    .leftJoin(users, eq(searchAuditLog.agentId, users.id))
    .where(whereClause)
    .orderBy(desc(searchAuditLog.searchTimestamp))
    .limit(limit)
    .offset(offset);

  const [{ total }] = await db
    .select({ total: sql<number>`count(*)` })
    .from(searchAuditLog)
    .where(whereClause);

  // Distinct sources for the filter dropdown.
  const sources = await db
    .selectDistinct({ source: searchAuditLog.dataSource })
    .from(searchAuditLog)
    .orderBy(searchAuditLog.dataSource);

  return NextResponse.json({
    logs: rows,
    total: Number(total),
    page,
    limit,
    sources: sources.map((s) => s.source),
  });
});
