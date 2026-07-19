import { NextRequest, NextResponse } from "next/server";
import { withApi, parseJson, jsonError } from "@/lib/api";
import { requireUser, canTrace } from "@/lib/auth";
import { rateLimit } from "@/lib/rate-limit";
import { runSkipTrace } from "@/lib/tracing/waterfall";
import { z } from "zod";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

const bodySchema = z.object({
  // Legacy UI trace type aliases: quick / waterfall / full map onto the engine.
  traceType: z
    .enum(["quick", "waterfall", "full", "individual", "retrace"])
    .default("waterfall"),
  permissiblePurpose: z
    .string()
    .min(5)
    .max(255)
    .default("Collection of debt (FCRA §604(a)(3)(A))"),
});

/**
 * POST /api/accounts/:id/trace — execute the multi-provider skip-trace
 * waterfall, persist every provider step + audit entry + discovered contacts,
 * and return both the legacy UI shape and the rich outcome.
 */
export const POST = withApi<Ctx>(async (req: NextRequest, ctx) => {
  const user = await requireUser(canTrace);
  const { id } = await ctx.params;

  const perMinute = Number(process.env.TRACE_RATE_LIMIT_PER_MINUTE ?? 12);
  const rl = rateLimit(`trace:${user.id}`, perMinute, 60_000);
  if (!rl.ok) {
    return jsonError(429, `Trace rate limit reached — retry in ${rl.retryAfterSec}s`);
  }

  const body = await parseJson(req, bodySchema).catch(() => ({
    traceType: "waterfall" as const,
    permissiblePurpose: "Collection of debt (FCRA §604(a)(3)(A))",
  }));

  let result;
  try {
    result = await runSkipTrace({
      accountId: id,
      agentId: user.id,
      traceType:
        body.traceType === "retrace"
          ? "retrace"
          : body.traceType === "full"
            ? "retrace" // "full" re-runs every tier, equivalent to a retrace pass
            : "individual",
      permissiblePurpose: body.permissiblePurpose,
    });
  } catch (err) {
    if (err instanceof Error && err.message.includes("not found")) {
      return jsonError(404, "Account not found");
    }
    throw err;
  }

  const sourcesQueried = result.queries.map((q) => q.providerName);

  return NextResponse.json({
    success: true,
    // ── legacy UI contract ────────────────────────────────────────────────
    finalScore: result.confidenceScore,
    resultStatus: result.resultStatus,
    newAccountStatus: result.statusApplied,
    sourcesQueried,
    // ── rich outcome ──────────────────────────────────────────────────────
    accountId: result.accountId,
    resultId: result.resultId,
    profileFacets: result.profileFacets,
    deepFindings: result.deepFindings,
    confidenceScore: result.confidenceScore,
    bestAddress: result.bestAddress ?? null,
    bestPhone: result.bestPhone ?? null,
    bestEmail: result.bestEmail ?? null,
    contactsUpserted: result.contactsUpserted,
    complianceFlagsCreated: result.complianceFlagsCreated,
    waterfallResults: result.queries.map((q) => ({
      provider: q.providerName,
      code: q.providerCode,
      tier: q.tier,
      mode: q.mode,
      found: q.found,
      confidence: q.confidence,
      latencyMs: q.latencyMs,
      error: q.error ?? null,
      addresses: q.addresses.length,
      phones: q.phones.length,
      emails: q.emails.length,
      properties: q.properties.length,
      liens: q.liens.length,
      employments: q.employments.length,
      utilities: q.utilities.length,
    })),
    complianceHits: result.complianceHits,
  });
});
