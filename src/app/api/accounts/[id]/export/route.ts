import { NextRequest, NextResponse } from "next/server";
import { withApi, jsonError } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { toCsv } from "@/lib/csv";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/**
 * GET /api/accounts/:id/export?format=json|csv
 *
 * Full case-file export: identity, contacts, network, compliance flags,
 * deep profile (property/legal/employment/utility), trace results,
 * provider waterfall steps, and FCRA audit entries.
 *
 *   format=json (default) → complete machine-readable case file
 *   format=csv            → contacts table as CSV
 */
export const GET = withApi<Ctx>(async (req: NextRequest, ctx) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  const format = new URL(req.url).searchParams.get("format") ?? "json";

  // Reuse the canonical detail assembly.
  const base = new URL(req.url);
  const detailUrl = `${base.origin}/api/accounts/${id}`;
  const detailRes = await fetch(detailUrl, {
    headers: { cookie: req.headers.get("cookie") ?? "" },
    cache: "no-store",
  });
  if (detailRes.status === 404) return jsonError(404, "Account not found");
  if (!detailRes.ok) return jsonError(detailRes.status, "Failed to assemble case file");
  const d = await detailRes.json();

  if (format === "csv") {
    const csv = toCsv(
      [
        "type", "value", "phone_type", "confidence", "sources", "source_tier",
        "provider", "first_seen", "last_seen", "current", "verified",
        "cross_verified", "tcpa", "dnc",
      ],
      (d.contacts ?? []).map((c: Record<string, unknown>) => [
        c.contactType, c.value, c.phoneType ?? "", c.confidenceScore,
        c.sources ?? "", c.sourceTier ?? "", c.sourceProvider ?? "",
        c.firstSeen ?? "", c.lastSeen ?? "", c.isCurrent, c.verified,
        c.crossVerified, c.tcpaFlagged, c.dncStatus,
      ])
    );
    return new NextResponse(csv, {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="case_${id.slice(0, 8)}_contacts.csv"`,
      },
    });
  }

  const caseFile = {
    meta: {
      exportedAt: new Date().toISOString(),
      exportedBy: `${user.firstName} ${user.lastName} <${user.email}>`,
      framework: "SkipTrace Pro case file v1",
      notice:
        "Contains SSA-adjacent personal data. Handle per FCRA/GLBA. Distribution restricted to permissible-purpose users.",
    },
    account: d.account,
    contacts: d.contacts,
    network: d.network,
    complianceFlags: d.flags,
    deepProfile: {
      properties: d.properties ?? [],
      legal: d.legal ?? [],
      employments: d.employments ?? [],
      utilities: d.utilities ?? [],
    },
    traceResults: d.results,
    providerQueries: d.providerQueries ?? [],
    caseNotes: d.notes,
    auditTrail: d.auditLogs,
  };

  return new NextResponse(JSON.stringify(caseFile, null, 2), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="case_${id.slice(0, 8)}_${d.account?.debtorLastName ?? "profile"}.json"`,
    },
  });
});
