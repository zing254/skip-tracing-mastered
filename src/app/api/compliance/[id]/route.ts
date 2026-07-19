import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { complianceFlags, caseNotes } from "@/db/schema";
import { eq } from "drizzle-orm";
import { withApi, parseJson, jsonError } from "@/lib/api";
import { requireUser, canResolveFlags } from "@/lib/auth";
import { complianceResolveSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/** PATCH /api/compliance/:id — resolve/reactivate a compliance flag. */
export const PATCH = withApi<Ctx>(async (req: NextRequest, ctx) => {
  const user = await requireUser(canResolveFlags);
  const { id } = await ctx.params;
  const body = await parseJson(req, complianceResolveSchema);

  const [flag] = await db
    .select({ id: complianceFlags.id, accountId: complianceFlags.accountId })
    .from(complianceFlags)
    .where(eq(complianceFlags.id, id))
    .limit(1);
  if (!flag) return jsonError(404, "Compliance flag not found");

  const [updated] = await db
    .update(complianceFlags)
    .set({
      isActive: !body.resolved,
      resolvedAt: body.resolved ? new Date() : null,
    })
    .where(eq(complianceFlags.id, id))
    .returning();

  if (body.notes && flag.accountId) {
    await db.insert(caseNotes).values({
      accountId: flag.accountId,
      agentId: user.id,
      note: `Compliance flag ${body.resolved ? "resolved" : "reactivated"}: ${body.notes}`,
    });
  }

  return NextResponse.json({ flag: updated });
});
