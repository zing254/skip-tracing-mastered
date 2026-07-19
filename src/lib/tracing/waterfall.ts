import { db } from "@/db";
import {
  accounts,
  contactRecords,
  debtorNetworks,
  complianceFlags,
  debtors,
  employmentRecords,
  legalRecords,
  propertyRecords,
  providerQueries,
  searchAuditLog,
  skipTraceResults,
  utilityRecords,
} from "@/db/schema";
import { and, eq, inArray } from "drizzle-orm";
import { providerAdapters, getProvidersConfig } from "./providers";
import type {
  ComplianceHit,
  DebtorIdentity,
  FoundEmployment,
  FoundLien,
  FoundProperty,
  FoundUtility,
  ProviderQueryResult,
  WaterfallOutcome,
} from "./types";
import { normalizePhone } from "../format";
import { computeOutcome, consensusFacets, normAddr } from "./scoring";

const PERMISSIBLE_PURPOSE_DEFAULT =
  "Collection of debt (FCRA §604(a)(3)(A))";

export interface TraceRunInput {
  accountId: string;
  agentId: string;
  traceType: "individual" | "batch" | "retrace";
  batchJobId?: string | null;
  permissiblePurpose?: string;
}

export interface TraceRunOutput extends WaterfallOutcome {
  accountId: string;
  resultId: string;
  statusApplied: "located" | "unresolved";
  contactsUpserted: number;
  complianceFlagsCreated: number;
  profileFacets: {
    properties: number;
    liens: number;
    employments: number;
    utilities: number;
  };
  deepFindings: {
    properties: FoundProperty[];
    liens: FoundLien[];
    employments: FoundEmployment[];
    utilities: FoundUtility[];
  };
}

// ─── Orchestration ────────────────────────────────────────────────────────────

export async function runSkipTrace(input: TraceRunInput): Promise<TraceRunOutput> {
  const [row] = await db
    .select({
      accountId: accounts.id,
      debtorId: accounts.debtorId,
      accountStatus: accounts.skipTraceStatus,
      firstName: debtors.firstName,
      lastName: debtors.lastName,
      middleName: debtors.middleName,
      ssnLast4: debtors.ssnLast4,
      dob: debtors.dob,
    })
    .from(accounts)
    .innerJoin(debtors, eq(accounts.debtorId, debtors.id))
    .where(eq(accounts.id, input.accountId))
    .limit(1);

  if (!row) throw new Error(`Account ${input.accountId} not found`);

  const identity: DebtorIdentity = {
    firstName: row.firstName,
    lastName: row.lastName,
    middleName: row.middleName,
    ssnLast4: row.ssnLast4,
    dob: row.dob,
  };

  // Last-known address context (internal data) for reference.
  const lastKnown = await db
    .select({ value: contactRecords.value })
    .from(contactRecords)
    .where(
      and(
        eq(contactRecords.debtorId, row.debtorId),
        eq(contactRecords.contactType, "address"),
        eq(contactRecords.sourceTier, "internal")
      )
    )
    .limit(1);
  identity.lastKnownAddress = lastKnown[0]?.value ?? null;

  const cfg = getProvidersConfig();
  const stopAt = cfg.waterfallStopConfidence;

  const purpose = input.permissiblePurpose ?? PERMISSIBLE_PURPOSE_DEFAULT;
  const now = new Date();

  const persistQuery = async (result: ProviderQueryResult) => {
    // Per-provider step detail…
    await db.insert(providerQueries).values({
      accountId: input.accountId,
      agentId: input.agentId,
      batchJobId: input.batchJobId ?? null,
      providerCode: result.providerCode,
      providerName: result.providerName,
      tier: result.tier,
      status: result.error ? "error" : result.found ? "hit" : "no_hit",
      mode: result.mode,
      confidence: String(result.confidence.toFixed(2)),
      latencyMs: result.latencyMs,
      tracePhase: result.tracePhase,
      resultPayload: {
        addresses: result.addresses,
        phones: result.phones.map((p) => ({ ...p, number: undefined })), // don't duplicate PII in payloads
        emails: result.emails.map((e) => ({ ...e, address: undefined })),
        relatives: result.relatives.length,
        properties: result.properties,
        liens: result.liens,
        employments: result.employments,
        utilities: result.utilities.length,
        error: result.error,
      },
      errorMessage: result.error ?? null,
    });

    // …and the immutable FCRA audit trail.
    await db.insert(searchAuditLog).values({
      accountId: input.accountId,
      agentId: input.agentId,
      dataSource: result.providerName,
      permissiblePurpose: purpose,
      queryInput: {
        firstName: identity.firstName,
        lastName: identity.lastName,
        ssnLast4: identity.ssnLast4,
        dob: identity.dob,
        mode: result.mode,
      },
      resultSummary: {
        found: result.found,
        confidence: result.confidence,
        addresses: result.addresses.length,
        phones: result.phones.length,
        emails: result.emails.length,
        properties: result.properties.length,
        liens: result.liens.length,
        employments: result.employments.length,
        utilities: result.utilities.length,
        latencyMs: result.latencyMs,
        traceType: input.traceType,
      },
      searchTimestamp: now,
    });
  };

  // ── Phase 1: locate waterfall (early-stops on consensus) ────────────────
  const locateQueries: ProviderQueryResult[] = [];
  for (const adapter of providerAdapters.filter((a) => a.kind === "locate")) {
    const result = await adapter.query(identity, "");
    locateQueries.push(result);
    await persistQuery(result);
    const partial = computeOutcome(locateQueries);
    if (partial.confidenceScore >= stopAt && partial.resultStatus === "located") break;
    if (result.error) continue; // try next provider on soft errors
  }

  // ── Phase 2: enrichment pass — always runs to build the full profile ────
  const enrichQueries: ProviderQueryResult[] = [];
  for (const adapter of providerAdapters.filter((a) => a.kind === "enrich")) {
    const result = await adapter.query(identity, "");
    enrichQueries.push(result);
    await persistQuery(result);
  }

  const queries = [...locateQueries, ...enrichQueries];
  const outcome = computeOutcome(locateQueries);

  // ── Demote previously-active contacts before re-observing current ones ──
  await db
    .update(contactRecords)
    .set({ isActive: false })
    .where(
      and(
        eq(contactRecords.debtorId, row.debtorId),
        eq(contactRecords.isActive, true),
        inArray(contactRecords.contactType, ["address", "phone", "email"])
      )
    );

  // ── Persist contacts (upsert-ish, deduped) ──────────────────────────────
  let contactsUpserted = 0;
  const consensus = consensusFacets(queries.filter((q) => q.found));

  async function upsertContact(opts: {
    contactType: "address" | "phone" | "email";
    value: string;
    phoneType?: "mobile" | "landline" | "voip" | "unknown";
    confidence: number;
    sourceTier: ProviderQueryResult["sourceTier"];
    sourceProvider: string;
    sources: number;
    firstSeen?: string;
    lastSeen?: string;
    isCurrent?: boolean;
    tcpaFlagged?: boolean;
    dncStatus?: boolean;
  }) {
    const existing = await db
      .select({ id: contactRecords.id, confidenceScore: contactRecords.confidenceScore })
      .from(contactRecords)
      .where(
        and(
          eq(contactRecords.debtorId, row.debtorId),
          eq(contactRecords.contactType, opts.contactType),
          eq(contactRecords.value, opts.value)
        )
      )
      .limit(1);

    if (existing[0]) {
      const prevConf = Number(existing[0].confidenceScore ?? 0);
      await db
        .update(contactRecords)
        .set({
          confidenceScore: String(Math.max(prevConf, opts.confidence).toFixed(2)),
          lastSeen: opts.lastSeen ?? new Date().toISOString().slice(0, 10),
          isCurrent: opts.isCurrent ?? true,
          verified: true,
          crossVerified: opts.sources > 1,
          isActive: true,
          tcpaFlagged: opts.tcpaFlagged ?? false,
          dncStatus: opts.dncStatus ?? false,
        })
        .where(eq(contactRecords.id, existing[0].id));
    } else {
      await db.insert(contactRecords).values({
        debtorId: row.debtorId,
        accountId: input.accountId,
        contactType: opts.contactType,
        value: opts.value,
        phoneType: opts.phoneType ?? null,
        confidenceScore: String(opts.confidence.toFixed(2)),
        sourceTier: opts.sourceTier,
        sourceProvider: opts.sourceProvider,
        firstSeen: opts.firstSeen ?? null,
        lastSeen: opts.lastSeen ?? new Date().toISOString().slice(0, 10),
        isCurrent: opts.isCurrent ?? true,
        verified: true,
        crossVerified: opts.sources > 1,
        tcpaFlagged: opts.tcpaFlagged ?? false,
        dncStatus: opts.dncStatus ?? false,
      });
    }
    contactsUpserted += 1;
  }

  for (const q of queries.filter((x) => x.found)) {
    for (const a of q.addresses) {
      const sourcesN = consensus.addresses.find((c) => normAddr(c.value.full) === normAddr(a.full))?.sources ?? 1;
      await upsertContact({
        contactType: "address",
        value: a.full,
        confidence: q.confidence,
        sourceTier: q.sourceTier,
        sourceProvider: q.providerName,
        sources: sourcesN,
        firstSeen: a.firstSeen,
        lastSeen: a.lastSeen,
        isCurrent: a.isCurrent,
      });
    }
    for (const p of q.phones) {
      const normalized = normalizePhone(p.number) ?? p.number;
      const sourcesN = consensus.phones.find((c) => c.value.number === p.number)?.sources ?? 1;
      await upsertContact({
        contactType: "phone",
        value: normalized,
        phoneType: p.phoneType,
        confidence: q.confidence,
        sourceTier: q.sourceTier,
        sourceProvider: q.providerName,
        sources: sourcesN,
        isCurrent: p.isCurrent,
        tcpaFlagged: p.phoneType === "mobile",
        dncStatus: p.onDncRegistry,
      });
    }
    for (const e of q.emails) {
      const sourcesN = consensus.emails.find(
        (c) => c.value.address.toLowerCase() === e.address.toLowerCase()
      )?.sources ?? 1;
      await upsertContact({
        contactType: "email",
        value: e.address.toLowerCase(),
        confidence: q.confidence,
        sourceTier: q.sourceTier,
        sourceProvider: q.providerName,
        sources: sourcesN,
        firstSeen: e.firstSeen,
        lastSeen: e.lastSeen,
        isCurrent: e.isCurrent,
      });
    }
    // Relatives/associates discovery (network tracing)
    for (const r of q.relatives) {
      const dup = await db
        .select({ id: debtorNetworks.id })
        .from(debtorNetworks)
        .where(and(eq(debtorNetworks.debtorId, row.debtorId), eq(debtorNetworks.name, r.name)))
        .limit(1);
      if (!dup[0]) {
        await db.insert(debtorNetworks).values({
          debtorId: row.debtorId,
          name: r.name,
          relationshipType: r.relationshipType,
          phone: r.phone ? normalizePhone(r.phone) ?? r.phone : null,
          address: r.address ?? null,
          sourceProvider: q.providerName,
        });
      }
    }
  }

  // ── Compliance flags surfaced during the trace ──────────────────────────
  let complianceFlagsCreated = 0;
  for (const hit of outcome.complianceHits) {
    const existing = await db
      .select({ id: complianceFlags.id })
      .from(complianceFlags)
      .where(
        and(
          eq(complianceFlags.debtorId, row.debtorId),
          eq(complianceFlags.flagType, hit.flagType),
          eq(complianceFlags.isActive, true)
        )
      )
      .limit(1);
    if (!existing[0]) {
      await db.insert(complianceFlags).values({
        debtorId: row.debtorId,
        accountId: input.accountId,
        flagType: hit.flagType,
        flagDate: hit.flagDate,
        source: hit.source,
        notes: hit.details,
        isActive: true,
      });
      complianceFlagsCreated += 1;
    }
  }

  // ── Deep-profile persistence: property / legal / employment / utility ───
  const deepFindings = {
    properties: [] as FoundProperty[],
    liens: [] as FoundLien[],
    employments: [] as FoundEmployment[],
    utilities: [] as FoundUtility[],
  };

  for (const q of enrichQueries.filter((x) => x.found)) {
    for (const p of q.properties) {
      const dup = await db
        .select({ id: propertyRecords.id })
        .from(propertyRecords)
        .where(and(eq(propertyRecords.debtorId, row.debtorId), eq(propertyRecords.address, p.address)))
        .limit(1);
      if (dup[0]) {
        await db
          .update(propertyRecords)
          .set({
            assessedValue: p.assessedValue?.toFixed(2) ?? null,
            occupancyStatus: p.occupancyStatus ?? null,
            isCurrent: p.isCurrent,
            confidenceScore: String(Math.max(q.confidence, 0).toFixed(2)),
            sourceProvider: q.providerName,
          })
          .where(eq(propertyRecords.id, dup[0].id));
      } else {
        await db.insert(propertyRecords).values({
          debtorId: row.debtorId,
          accountId: input.accountId,
          assetType: p.assetType,
          address: p.address,
          parcelId: p.parcelId ?? null,
          ownershipType: p.ownershipType ?? null,
          assessedValue: p.assessedValue?.toFixed(2) ?? null,
          purchaseDate: p.purchaseDate || null,
          deedType: p.deedType ?? null,
          occupancyStatus: p.occupancyStatus ?? null,
          sourceProvider: q.providerName,
          sourceTier: q.sourceTier,
          confidenceScore: String(q.confidence.toFixed(2)),
          isCurrent: p.isCurrent,
        });
      }
      deepFindings.properties.push(p);
    }
    for (const l of q.liens) {
      const key = l.caseNumber ?? l.filingDate;
      const dup = await db
        .select({ id: legalRecords.id })
        .from(legalRecords)
        .where(and(eq(legalRecords.debtorId, row.debtorId), eq(legalRecords.lienType, l.lienType), eq(legalRecords.caseNumber, key)))
        .limit(1);
      if (!dup[0]) {
        await db.insert(legalRecords).values({
          debtorId: row.debtorId,
          accountId: input.accountId,
          lienType: l.lienType,
          filingDate: l.filingDate || new Date().toISOString().slice(0, 10),
          amount: l.amount?.toFixed(2) ?? null,
          court: l.court ?? null,
          caseNumber: key,
          status: l.status,
          sourceProvider: q.providerName,
        });
      }
      deepFindings.liens.push(l);
    }
    for (const e of q.employments) {
      const dup = await db
        .select({ id: employmentRecords.id })
        .from(employmentRecords)
        .where(and(eq(employmentRecords.debtorId, row.debtorId), eq(employmentRecords.employerName, e.employerName)))
        .limit(1);
      if (dup[0]) {
        await db
          .update(employmentRecords)
          .set({
            status: e.status,
            position: e.position ?? null,
            endDate: e.endDate || null,
            incomeBand: e.incomeBand ?? null,
            confidenceScore: String(q.confidence.toFixed(2)),
            sourceProvider: q.providerName,
          })
          .where(eq(employmentRecords.id, dup[0].id));
      } else {
        await db.insert(employmentRecords).values({
          debtorId: row.debtorId,
          accountId: input.accountId,
          employerName: e.employerName,
          industry: e.industry ?? null,
          position: e.position ?? null,
          startDate: e.startDate || null,
          endDate: e.endDate || null,
          status: e.status,
          incomeBand: e.incomeBand ?? null,
          sourceProvider: q.providerName,
          confidenceScore: String(q.confidence.toFixed(2)),
        });
      }
      deepFindings.employments.push(e);
    }
    for (const u of q.utilities) {
      const dup = await db
        .select({ id: utilityRecords.id })
        .from(utilityRecords)
        .where(and(eq(utilityRecords.debtorId, row.debtorId), eq(utilityRecords.serviceAddress, u.serviceAddress), eq(utilityRecords.utilityType, u.utilityType)))
        .limit(1);
      if (dup[0]) {
        await db
          .update(utilityRecords)
          .set({ isActive: u.isActive, disconnectDate: u.disconnectDate || null, confidenceScore: String(q.confidence.toFixed(2)), sourceProvider: q.providerName })
          .where(eq(utilityRecords.id, dup[0].id));
      } else {
        await db.insert(utilityRecords).values({
          debtorId: row.debtorId,
          accountId: input.accountId,
          utilityType: u.utilityType,
          serviceAddress: u.serviceAddress,
          connectDate: u.connectDate || null,
          disconnectDate: u.disconnectDate || null,
          isActive: u.isActive,
          sourceProvider: q.providerName,
          confidenceScore: String(q.confidence.toFixed(2)),
        });
      }
      deepFindings.utilities.push(u);
    }
  }

  // Open liens/judgments are material risk intel — surface as case note in notes.
  const openLiens = deepFindings.liens.filter((l) => l.status === "open");
  const riskNote = openLiens.length
    ? `Enrichment: ${openLiens.length} open lien/judgment (total ≈ $${openLiens
        .reduce((s, l) => s + (l.amount ?? 0), 0)
        .toLocaleString()}).`
    : deepFindings.properties.length || deepFindings.employments.length
      ? `Enrichment: ${deepFindings.properties.length} propert(ies), ${deepFindings.employments.length} employment record(s), ${deepFindings.utilities.length} active utility connects.`
      : null;

  // ── Decide resulting account status ─────────────────────────────────────
  // Hard-block compliance screen: BOTH hits found during this trace AND any
  // pre-existing active flags on the debtor prevent a "located" transition.
  const existingBlocks = await db
    .select({ flagType: complianceFlags.flagType })
    .from(complianceFlags)
    .where(
      and(
        eq(complianceFlags.debtorId, row.debtorId),
        eq(complianceFlags.isActive, true),
        inArray(complianceFlags.flagType, ["bankruptcy", "deceased", "attorney_rep"])
      )
    )
    .limit(1);
  const traceBlock = outcome.complianceHits.some(
    (h) => h.flagType === "bankruptcy" || h.flagType === "deceased" || h.flagType === "attorney_rep"
  );
  const hardBlock = traceBlock || existingBlocks.length > 0;
  const located = outcome.resultStatus === "located" && !hardBlock;
  const statusApplied: "located" | "unresolved" = located ? "located" : "unresolved";

  // ── Persist final result ─────────────────────────────────────────────────
  const [result] = await db
    .insert(skipTraceResults)
    .values({
      accountId: input.accountId,
      agentId: input.agentId,
      resultStatus: hardBlock ? "not_found" : outcome.resultStatus,
      traceType: input.traceType,
      currentPhase: "api_waterfall",
      bestAddress: outcome.bestAddress?.full ?? null,
      bestPhone: outcome.bestPhone ? normalizePhone(outcome.bestPhone.number) ?? outcome.bestPhone.number : null,
      bestEmail: outcome.bestEmail?.address ?? null,
      confidenceScore: String(outcome.confidenceScore.toFixed(2)),
      sourcesQueried: queries.map((q) => ({
        provider: q.providerName,
        tier: q.tier,
        found: q.found,
        confidence: q.confidence,
        mode: q.mode,
      })),
      notes: [hardBlock ? "Trace halted: compliance restriction detected." : null, riskNote]
        .filter(Boolean)
        .join(" ") || null,
      completedAt: new Date(),
    })
    .returning({ id: skipTraceResults.id });

  // ── Update account ───────────────────────────────────────────────────────
  const nextRetrace = new Date();
  nextRetrace.setDate(nextRetrace.getDate() + (located ? 60 : 21));

  await db
    .update(accounts)
    .set({
      skipTraceStatus: row.accountStatus === "closed" ? "closed" : statusApplied,
      lastTraceDate: now,
      nextRetraceDue: row.accountStatus === "closed" ? null : nextRetrace,
      updatedAt: new Date(),
    })
    .where(eq(accounts.id, input.accountId));

  return {
    accountId: input.accountId,
    resultId: result!.id,
    statusApplied,
    contactsUpserted,
    complianceFlagsCreated,
    profileFacets: {
      properties: deepFindings.properties.length,
      liens: deepFindings.liens.length,
      employments: deepFindings.employments.length,
      utilities: deepFindings.utilities.length,
    },
    deepFindings,
    ...outcome,
    // Responses must show EVERY vendor step (locate + enrichment).
    queries,
  };
}
