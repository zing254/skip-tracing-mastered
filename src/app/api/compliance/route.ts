import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import {
  complianceFlags,
  debtors,
  accounts,
  bankClients,
} from "@/db/schema";
import { eq, desc, sql } from "drizzle-orm";
import { withApi, jsonError } from "@/lib/api";
import { requireUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export const GET = withApi(async (req: NextRequest) => {
  await requireUser();
  const { searchParams } = new URL(req.url);
  const activeOnly = searchParams.get("active") === "true";
  const typeFilter = searchParams.get("type");

  const whereParts = [];
  if (activeOnly) whereParts.push(eq(complianceFlags.isActive, true));
  if (typeFilter) {
    whereParts.push(
      eq(
        complianceFlags.flagType,
        typeFilter as "bankruptcy" | "deceased" | "attorney_rep" | "do_not_contact" | "minor"
      )
    );
  }

  const flags = await db
    .select({
      id: complianceFlags.id,
      flagType: complianceFlags.flagType,
      flagDate: complianceFlags.flagDate,
      source: complianceFlags.source,
      notes: complianceFlags.notes,
      isActive: complianceFlags.isActive,
      resolvedAt: complianceFlags.resolvedAt,
      createdAt: complianceFlags.createdAt,
      debtorFirst: debtors.firstName,
      debtorLast: debtors.lastName,
      debtorDob: debtors.dob,
      accountNumber: accounts.accountNumber,
      accountId: accounts.id,
      bankName: bankClients.name,
    })
    .from(complianceFlags)
    .leftJoin(debtors, eq(complianceFlags.debtorId, debtors.id))
    .leftJoin(accounts, eq(complianceFlags.accountId, accounts.id))
    .leftJoin(bankClients, eq(accounts.bankClientId, bankClients.id))
    .where(whereParts.length ? sql.join(whereParts, sql` and `) : undefined)
    .orderBy(desc(complianceFlags.createdAt));

  if (!flags) return jsonError(500, "Query failed");

  const typeCounts = await db
    .select({
      flagType: complianceFlags.flagType,
      count: sql<number>`count(*)`,
      active: sql<number>`sum(case when ${complianceFlags.isActive} = true then 1 else 0 end)`,
    })
    .from(complianceFlags)
    .groupBy(complianceFlags.flagType);

  return NextResponse.json({ flags, typeCounts });
});
